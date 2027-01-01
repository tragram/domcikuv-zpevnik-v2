# Architecture — Domcikův Zpěvník v2

A songbook / chord-sheet web app: browse songs, view them with transposable
chords, edit/submit new versions, and optionally "listen along" with someone
else's live session. It runs entirely on Cloudflare's edge stack as **one
deployable unit** — a single Worker serves both the static SPA and its API,
backed by D1, R2, KV, a Durable Object, and a Queue.

```
Browser (React SPA, PWA)
        │
        │ HTTPS / WebSocket
        ▼
┌───────────────────────────── Cloudflare Worker ─────────────────────────────┐
│                                                                              │
│  Static assets (dist/client) ── SPA fallback ──► index.html + JS bundle     │
│  "/api/*"        ── run_worker_first ──►  Hono app (src/worker/index.ts)    │
│  WebSocket upgrade on /api/session/* ──► SessionSync Durable Object         │
│                                                                              │
│   D1 (SQLite via Drizzle)   R2 (assets/illustrations)   KV (songDB version) │
│   Queue (illustration-queue, consumed by the same Worker's queue() handler) │
└──────────────────────────────────────────────────────────────────────────────┘
```

Routing between "serve the SPA" and "run the API" is done purely by
Cloudflare's asset config (`wrangler.jsonc`: `not_found_handling:
"single-page-application"`, `run_worker_first: ["/api/*"]`) — there is no
separate API host, no CORS story, and no reverse proxy to reason about.

---

## 1. Repository layout

```
src/
  lib/        shared code — imported by BOTH worker and web
  worker/     Cloudflare Worker: Hono API, Durable Object, background helpers
  web/        React SPA (routes, features, components, hooks, services)
scripts/      Node/tsx maintenance scripts (backup, sync, seeding, YouTube backfill)
songs/        static snapshot of production content (chordpro, illustrations, PDFs)
drizzle/      generated SQL migrations for D1
.github/workflows/  CI + scheduled data-sync jobs
```

### `src/lib` — shared kernel

Code that must produce identical results on the server, in the browser and in
`scripts/` (so edits and views agree, and Drizzle types are the single source
of truth). **`src/lib` imports nothing from `src/web` or `src/worker`.**

- `db/schema/*` — Drizzle table definitions + relations (see §4);
  `db/database.ts` — the `AppDatabase` type.
- `contracts/*` — the client/server contract: Zod request schemas shared by
  the Hono routes (server-side validation) and the web forms (client-side
  validation), the API response types (`api-types.ts`), the SessionSync
  WebSocket protocol (`session-sync.ts`) and the JSend response parser
  (`jsend.ts`).
- `chordpro.ts`, `chords2chordpro.ts`, `chordSyllables.ts`, `formatChordpro.ts` — ChordPro
  parsing/generation/formatting.
- `chords.ts` — the only place that reads, writes, transposes and spells chord
  names, including the Czech H/B. ChordSheetJS only lays out the sheet; it
  must not get a key or normalize chords, or it renames them.
- `musicTypes.ts` (Note/Key/SongRange), `songData.ts` (the `SongData` model),
  `song-types.ts` — song domain model, also used by the sync scripts.
- `song-ids.ts`, `youtube.ts`, `nickname.ts` — small pure-logic helpers, each
  with a co-located `*.test.ts`.

### Import boundaries

Enforced by ESLint (`eslint.config.js`), errors fail CI:

- `src/lib` → nothing outside `src/lib`.
- `src/web` → `src/lib`, and the worker **only** via `src/worker/api-client`
  (not even `import type` from other worker files — put shared types in
  `src/lib/contracts`).
- `src/worker` → `src/lib`, never `src/web`.
- Cross-area imports use the `src/...` alias; `~/` is for web-internal imports.

---

## 2. Worker / API (`src/worker`)

### Request pipeline

`src/worker/index.ts` builds one Hono app (`buildApp()` in `api/utils.ts`,
typed with `AppEnv` — `Bindings: Env`, `Variables: { SESSION, USER, db }`).
A single global middleware:

1. Instantiates Drizzle against `c.env.DB` and stashes it as `c.var.db`.
2. Calls `better-auth`'s `getSession` and, if valid, sets `c.var.SESSION` /
   `c.var.USER`.
3. Fires-and-forgets a `lastLogin` timestamp update (`waitUntil`, doesn't
   block the request).

An `onError` handler on the exported `route` (not on `app`: `basePath()` returns
a copy without it) turns `HTTPException`s and `ZodError`s into a consistent
**JSend** envelope (`responses.ts`: `successJSend` / `failJSend` for expected
4xx / `errorJSend` for 5xx), so individual routes don't each reimplement error
shaping. Throw an `HTTPException` for anything the user should read; every other
error is logged and answered with a generic "Internal server error".

In the browser, failed mutations show a toast from the shared `MutationCache`
(`query-client.ts`). A mutation that shows its own message sets
`meta: { showsOwnError: true }`. Use `errorMessage()` (`lib/error-message.ts`)
to turn any error into text for the user.

Routes are mounted under `/api`:

| Path              | File                          | Responsibility |
|-------------------|-------------------------------|----------------|
| `/auth/*`         | `api/auth.ts`                 | better-auth handler (Google/GitHub OAuth + email/password) |
| `/songs/*`        | `api/songDB.ts`                | song list (full + incremental), single-song fetch, songbooks, illustrations/prompts, delegates `/songs/external/*` to `api/external.ts` |
| `/favorites/*`    | `api/favorites.ts`             | per-user songbook (favorite + pin + personal key/capo); the app sends every change to `/changes` |
| `/editor/*`       | `api/editor.ts`                | create/update song versions, AI chord autofill, submission history |
| `/youtube/*`      | `api/youtube.ts`               | YouTube metadata lookups |
| `/profile/*`      | `api/userProfile.ts`           | user profile (nickname, public songbook toggle, etc.) |
| `/admin/*`        | `api/admin/*.ts`                | moderation: songs, users, illustrations, illustration prompts, AI preparation of sheets for approval |
| `/illustrations/*`| `api/admin/illustrations.ts`   | AI illustration generation, gated by `adminOrTrustedMiddleware`; also the Queue consumer entry point |
| `/session/*`      | `api/sessions.ts`              | HTTP bridge into the `SessionSync` Durable Object (WebSocket upgrade + REST snapshot) |

### Public dataset snapshots (D1 read budget)

The Workers Free plan caps D1 at 5M rows read/day, and rows read is the
metric closest to its limit. The two public datasets every visitor loads are
therefore served from KV snapshots (`helpers/snapshot-cache.ts`):

| Dataset     | Endpoints                                              | Rebuild cost | Snapshot hit |
|-------------|--------------------------------------------------------|--------------|--------------|
| `catalog`   | `GET /songs`, and `/songs/incremental` when the client's `songDBVersion` is stale | ~4.3k rows | 1 row |
| `songbooks` | `GET /songs/songbooks`                                 | ~760 rows    | 1 row |

- **Key:** `snapshot:<dataset>:<variant>:<version>`. `version` comes from the
  `cache_watermark` table; the catalog's `variant` is the KV `songDB-version`,
  so "reset songDB version" also forces a new snapshot.
- **Invalidation lives in the database, not in route code.** SQLite triggers
  (`drizzle/0017_cache_watermarks.sql`) bump a dataset's watermark in the same
  statement as every write it depends on, so no write path (routes,
  better-auth, cascades, scripts) can forget it:
  - `catalog`: any insert/update/delete on `song`, `song_version`,
    `song_submission`, `song_import`, `song_illustration` (`song_revision` is
    only written by `song_version` triggers).
  - `songbooks`: favorites added/removed by public users; a user's name,
    nickname, image or `is_favorites_public` changing; public users
    inserted/deleted. Pins, key/capo and `last_login` do not count.
- Keys are immutable: a change produces a new key, old ones expire after 7
  days. Watermarks only grow, and a lost row restarts at the current epoch ms,
  so a key is never reused for different data.
- Snapshots are stored and served as JSON strings (`successJSendRaw`) — parsing
  the ~2 MB catalog per request would exceed the free plan's CPU budget.
- If the watermark can't be read (e.g. the worker deployed before migration
  0017), the dataset is served uncached. If D1 is down, these endpoints fail
  as before; returning clients keep working from their IndexedDB cache.

**When changing this:** a new table or column that `retrieveSongs()` or
`getSongbooks()` reads needs a matching trigger in a new migration (Drizzle
can't express triggers; see §7). After a D1 Time Travel restore, press
"reset songDB version", since the watermark rolls back with the data.

Authorization is layered as **middleware**, not scattered checks:
`adminMiddleware` / `adminOrTrustedMiddleware` (`api/utils.ts`) gate whole
route groups; individual handlers still re-check ownership (e.g. "users can only
delete their own pending version") where the rule is per-row rather than
per-route.

### Songs & the editing/versioning workflow

`song` is a stable identity; all content lives in `songVersion` rows with a
status machine:

```
pending ──(approve)──► published ──(new published version)──► archived
   │                                                              
   └──(reject)──► rejected                     (any status) ──► deleted
```

- `song.currentVersionId` points at the version clients should render.
- A submission by a non-trusted user creates a `pending` version; a trusted
  user's or admin's edit publishes directly (`editor.ts` checks
  `user.isTrusted` / `isAdmin` before calling `createSongVersion`).
- On submit, the submitter's own songbook is pinned to their new version
  (`favorite-helpers.setSongbookEntry`) so their in-progress edit shows in
  *their* view immediately regardless of approval state — but doesn't leak
  into other users' feeds until approved.
- `songImport` records external-source lineage (scraped from `cifraclub`,
  `pisnicky-akordy`, `zpevnik-skorepova` — see `worker/helpers/external-search/`)
  so an imported song can be traced back to its source. Every import is tidied
  up by exact rules, without AI (`lib/tidySheet.ts`: chord positions, repeat
  signs, unneeded labels, missing spaces, sections written out again); `songImport.originalContent` keeps
  the source's own text.
- Illustrations follow the same "immutable record + current pointer" shape:
  `illustrationPrompt` (AI-generated summary text) → `songIllustration`
  (generated image + thumbnail), with `song.currentIllustrationId` selecting
  the active one. Generation is queued (`ILLUSTRATION_QUEUE`) rather than
  synchronous — `worker/index.ts`'s exported `queue()` handler calls
  `coreGenerateIllustration` for each message and acks/retries individually.

### Live "listen-along" sessions — the `SessionSync` Durable Object

This is the most intricate part of the backend
(`src/worker/durable-objects/SessionSync.ts`). One Durable Object instance
per session; a "master" browser tab pushes song/transpose state, and any
number of "follower" tabs receive it over WebSocket.

```
 Master tab                SessionSync DO                 Follower tab(s)
 ──────────                ──────────────                 ───────────────
 connect ws?role=master ─► accepts, closes any prior
                            master (sends master-replaced)
 update-song ───────────►  validate sender == current master
                            persist state + debounced D1 write
                            broadcast "sync" ─────────────► apply song/transpose
                            reply "update-ok" (audience)
                        ◄── relay-subtree (if a follower is
                            itself relaying to sub-followers)
 client-count (periodic
   liveness sweep) ◄──────  alarm() re-sweeps every 60s
```

Notable design points:

- **Hibernatable WebSockets** — the DO uses `ctx.acceptWebSocket` +
  `serializeAttachment`/`deserializeAttachment` so socket metadata survives
  the DO going to sleep between messages; no in-memory-only state that a
  hibernation cycle could lose (session state is also persisted to
  `ctx.storage`).
- **Ghost detection without relying on close events** — Cloudflare
  auto-responds to client pings without waking the DO
  (`setWebSocketAutoResponse`), and records a per-socket last-ping
  timestamp. A socket is considered dead if unseen for `STALE_AFTER_MS`
  (~2 missed 90s heartbeats); a periodic `alarm()` sweep (`SWEEP_INTERVAL_MS`
  = 60s) recounts and self-corrects even if no explicit close/leave ever
  arrives (e.g. a laptop closed mid-session).
- **Relay chains** — a follower can itself act as a relay to its own
  sub-followers (`useMasterRelay` on the client side); the DO tracks each
  relaying follower's reported `subtree` of client ids so the audience count
  is by *distinct client identity*, not a naive sum (a client reachable both
  directly and via a relay is counted once). Cycle detection
  (`loop-detected`) cascades a warning down the whole chain.
- **Debounced D1 writes** — every song change doesn't hit D1; writes to the
  `syncSession` history table are debounced 5s (except the very first song
  of a session and the "stopped relaying" transition, which flush
  immediately) so rapid transpose/song changes don't flood the database.
  Relayed (non-first-party) updates never write to D1 at all, so a
  follower-of-a-follower doesn't pollute the "who's listening to what" list.

---

## 3. Auth

`better-auth` (`src/worker/auth.ts`), backed by the same D1/Drizzle
instance via `drizzleAdapter`. Supports email/password plus Google and GitHub
OAuth. The `user` table carries app-specific fields alongside the auth
essentials: `nickname`, `isFavoritesPublic`, `isAdmin`, `isTrusted`.
`isTrusted` gates auto-publish-on-edit and AI autofill; `isAdmin` gates the
admin dashboard, moderation actions and the editor's "Tidy Up with AI". `src/web/lib/auth-client.ts` is the
matching browser-side client used by the login/signup/profile routes.

---

## 4. Data model (`src/lib/db/schema`)

```
 user ──< songVersion (author)         user ──< favorites ──> song
   │                                              (songbook entry: pin +
   ├──< account, session, verification            personal key/capo override)
   │      (better-auth tables)
   │
   └──< syncSession (history of "listen-along" sessions, written by the DO)

 cacheWatermark (one row per cached public dataset; maintained by triggers,
                 excluded from backups — see "Public dataset snapshots")

 song ──< songVersion ──> songImport (optional external-source lineage)
   │  \
   │   └─ currentVersionId (which version is "live")
   │
   └──< songIllustration ──> illustrationPrompt
        (song.currentIllustrationId picks the active illustration)
```

Everything money/content-shaped is soft-deleted (`deleted: boolean`) rather
than actually removed, and most tables carry `createdAt`/`updatedAt` —
consistent with the "never lose a user's submission" design goal visible in
the editor flow.

---

## 5. Frontend (`src/web`)

### Routing

TanStack Router, file-based under `routes/`, with a generated
`routeTree.gen.ts` giving fully-typed navigation/params. Notable route groups:

- `song/$songId` — the main song view.
- `feed/$masterNickname` — join someone's live session by nickname.
- `edit/$songId`, `edit/index` — editor for an existing / new song.
- `(auth)/login|signup|profile|submissions` — auth-gated pages.
- `admin`, `gallery`, `import` — moderation, illustration browsing, external
  song import.

The router context carries `queryClient` and a typed `api` client
(`main.tsx`), so every route loader has both available without prop drilling.

### Server ↔ client type-sharing without leakage

`src/worker/api-client.ts` builds a Hono RPC client:

```ts
import type { route } from "./index";   // TYPE-ONLY import
const client = hc<typeof route>("/");
```

Because it imports only the *type* of the Hono app, the browser bundle gets
full end-to-end type safety for every route's params/response shape without
pulling in server-only SDKs (OpenAI, `@google/genai`, octokit, the S3 client)
that the worker code imports — those never end up in client JS.

`src/web/services/*-service.ts` wrap this client per domain (song, editor,
favorites, admin, illustrations, user) and are the only place UI code talks
to the network; features call services, not the raw client.

### Offline-first data layer

TanStack Query loads data and holds it in memory. What stays on the device is
decided separately, in `src/web/lib/`:

- `offline-store.ts` — an IndexedDB store of named records (database
  `zpevnik`), all-or-nothing transactions over them, and announcements of
  changed records to the other tabs.
- `offline-records.ts` — what is saved, and the rules: only a complete answer
  replaces a record, so a failed request never deletes anything; of two answers
  the one requested later wins; records with an `owner` are written only while
  that account is logged in and removed when it logs out; opened sheets and
  songbooks are limited to the most recent ones. The songs' record also holds
  their sync position.
- `query-client.ts` — puts the records into the query cache at start and when
  another tab changes them. `cacheRestored` is a promise the router's root
  route awaits before running loaders; a 5s limit keeps a stalled IndexedDB
  read from blanking the UI.
- `account.ts` — whose data the app shows, and what to drop from memory when
  that changes.

To keep another query offline, use `download` in its `queryFn`. Queries that don't are kept in memory only. When a record's shape
changes incompatibly, raise `FORMAT`: older records are then ignored until the
next download replaces them.

Requests fail right away offline (`networkMode: "always"`) and keep the data
they couldn't refresh. `use-is-online.ts` is the one connection check, for
TanStack Query too, so everything old is refreshed after reconnecting.

A login the server no longer knows is marked as expired. The songbook then stays
visible until someone logs out, but everything else treats the person as logged
out: `useUserData()` returns null unless called with `evenIfExpired`, and those
callers check `loginExpired` before offering anything that needs the server.

**Changes of the songbook** (songs, key, capo, saved version) all go through
`changeSongbook` in `songbook-changes.ts`, online and offline alike. They wait in
a record on the device until the server accepts them, one per song with the wanted
result, and the app shows them on top of the server's songbook
(`withWaitingChanges`; read the songbook with `getSongbook` or the hooks in
`use-user-data.ts`, not from the query directly). They are sent 2 s after the last
change, at start, after logging in or reconnecting, and when the page is hidden or
shown again, by one tab at a time. `POST /favorites/changes` answers with the
resulting songbook.

The latest *change* wins, not the latest upload, per song
(`applySongbookChanges` in `favorite-helpers.ts`). The app sends how long ago each
change was made, so a wrong device clock doesn't matter, and `favorites` keeps
`changed_at` and the login that made the change. An `edit` never brings back a
removed song; an `add` does, even if it's older than the removal, because removals
aren't remembered. Every other write to `favorites` must set `changed_at` too, as
`setSongbookEntry` does.

Logging out with unsent changes asks first (`log-out.ts`).

### Feature slices (`features/`)

Each feature owns its components, hooks, and utils together rather than
splitting by technical layer:

- **SongList** — browse/search (Fuse.js) + filter toolbar (language,
  vocal range, songbook) + sort.
- **SongView** — the core rendering surface:
  - `utils/` — ChordPro → renderable structure, transpose math, column
    layout, font sizing. ChordSheetJS cannot nest sections, so blocks inside
    them get special treatment in `preparseChordpro.ts`: tabs are moved out and
    put back after parsing, strumming (`{start_of_strumming 4/4}`, grammar in
    `lib/strumPattern.ts`) stays in place between two marker comments.
  - `hooks/useSongTranspose.ts` — per-user pinned key/capo logic (capo never
    re-spells chords, only shifts the sounding pitch — see project memory
    `songbook-personalization`).
  - `hooks/useSessionSync.ts` / `useMasterRelay.ts` — the client side of the
    `SessionSync` protocol described in §2, including reconnect/backoff and
    relay bridging.
- **Editor** — CodeMirror-based ChordPro editor, live preview
  (`react-codemirror-merge` for diffing), metadata form, AI autofill trigger,
  YouTube field. For admins, "Tidy Up with AI": exact rules run in code
  (`sheet-review.ts`), then Gemini gets the rest
  (`worker/helpers/sheet-review-instructions.ts`) with a list of the lines that
  are too long for a phone (`lib/longLines.ts`), and `checkSheetReview`
  compares the song as it is sung before and after, because the AI can't be
  trusted to report its own mistakes. Nothing is saved until the admin approves.
  Everyone sees suggestions under the text, found by rules without AI
  (`sheet-suggestions.ts`); they never block saving.
- **Gallery** — illustration browsing grid.
- **AdminDashboard** — tables + forms for moderating songs, users,
  illustrations, and illustration prompts.

### PWA / offline shell

`src/web/sw.ts` is a Workbox-based service worker (precaching + runtime
caching), paired with `OfflineIndicator` and `usePWAInstall` for the
install-prompt UX. This is layered *underneath* the offline data layer
described above — the SW caches the app shell/assets, IndexedDB keeps the data.

A new version downloads in the background and then waits, because it replaces the
app in every open tab at once. `app-updates.ts` applies it when someone refreshes
the page, presses the button in the settings, or returns to the app after 10+
minutes. The last happens only while online and if no tab would lose anything
(`isBusy`): only on the song list, a song or the gallery, without live sharing, a
search, a video, an open dialog or full screen, and with no other tab visible.
Unsaved work that would be lost (as in the editor) must call `holdAppReload`,
which delays every kind of restart.

### UI language (i18n)

The UI is English and Czech, via [Lingui](https://lingui.dev). The English text
in the source is the message id, and `src/web/locales/cs/messages.po` holds the
Czech. Song content (lyrics, titles) is not translated. The admin dashboard
stays English-only, though shared dialogs it uses (confirmation, delete) show
translated defaults. Error messages coming from the server are not translated.

- **Adding text:** write the English wrapped in a macro: `<Trans>…</Trans>` in
  JSX, or `` t`…` `` (from `useLingui()` in `@lingui/react/macro`) for props
  like `placeholder`/`aria-label`. Text defined outside a component (constants,
  stores) uses `` msg`…` `` from `@lingui/core/macro` and is rendered with
  `i18n._(descriptor)`, so it follows a language switch. Toasts and other
  non-component code use `` t`…` `` from `@lingui/core/macro`.
- **Plurals and placeholders:** use `<Plural>`/`plural()` for counts (Czech
  needs `one`/`few`/`many`/`other` forms). Put expressions in a named variable
  first (``const capo = …; t`Capo ${capo}` ``), so translators see `{capo}` rather
  than `{0}`. Write possessives as whole sentences ("Showing the version from
  {owner}'s songbook") with a separate sentence for when the name is unknown.
- **Not translated through the catalog:** `src/lib` is shared with the worker
  and can't use Lingui, so the web side wraps its text (`~/lib/version-label`,
  `~/lib/nickname-messages`, `~/lib/song-content-labels`,
  `localizeSchemaMessage` in the editor's validation hook). Song language names
  and month names come from `Intl` (`songLanguageName`, `monthName` in
  `~/lib/i18n`). Long-form help is one Markdown file per language
  (`Editor/components/help.{en,cs}.md`). ChordPro parsing (`SongView/utils`) is
  excluded from the lint rule on purpose. The service worker (`sw.ts`) can't
  use Lingui either: its offline reconnect page carries both languages inline
  and picks one from `navigator.languages`. Use `APP_NAME` for the app's name.
- **Then:** run `pnpm run i18n:extract` and fill the new empty `msgstr`
  entries in the Czech `.po` file.
- **Guardrails:** ESLint's `lingui/no-unlocalized-strings` flags bare text in
  all of `src/web` except the `untranslatedFiles` list in `eslint.config.js`
  (admin, tests, ChordPro utils, `sw.ts`). CI fails if the catalogs are stale (extract wasn't run),
  and the production build fails if any Czech translation is missing.
- **Runtime:** `src/web/lib/i18n.ts` picks the saved choice, then the browser
  language (`cs`/`sk` → Czech), then English. Both catalogs are bundled, so
  translations work offline. The switcher is in App settings and in the song
  list toolbar (`LanguageToggle`).
- **Tests** render in English; wrap translated components with `withI18n()`
  from `~/lib/test-i18n` (`useLingui` throws without a provider). The Vitest
  setup file `~/lib/test-setup.ts` activates English for code that calls `t`
  outside components.

---

## 6. Content pipeline & scripts (`scripts/`, `songs/`)

Production content doesn't only live in D1 — it's mirrored into the repo as
static files under `songs/` (chordpro, illustrations, PDFs, scraped source
snapshots), and that mirror is what actually ships in the client bundle for
fully-offline use. Two scheduled GitHub Actions keep the two in sync:

- **`sync.yml`** (nightly, 04:00 UTC) — `scripts/sync.ts` backs up the full
  D1 database to R2 as JSON (skipping ephemeral tables like `session` and
  `syncSession`). `scripts/sync/images.mjs` normalizes downloaded and historical
  static illustrations to real WebP (quality 80), retains existing valid WebP
  bytes, and repairs 128px thumbnails. Upload/R2 originals are unchanged.
  Validation decodes the complete snapshot and enforces WebP and thumbnail sizes.
  Cleanup verifies normalized static hashes separately from original R2 hashes.
  `scripts/sync/run.ts publish` runs tests, app/script typechecks and a production build before
  committing generated `songs/` files directly to `main`. It serializes syncs,
  skips unchanged exports, rejects changes outside the generated path allowlist,
  symlinks, invalid references/assets, and oversized files. Deletions above 5%
  in songs, metadata, or images stop publication unless explicitly overridden
  through the manual workflow input. Concurrent main changes restart export
  and all validation (up to three attempts); pushes are never forced.
  Cloudflare Workers Builds deploys the commit; sync waits for the exact SHA's
  successful Cloudflare check before succeeding and triggering cleanup.
  Failures produce an Actions summary without creating a PR. The sync must
  have permission to push to main; it never bypasses branch protection.
- **`sync-cleanup.yml`** — after successful sync, daily at 04:30 UTC, and after production deployment
  events: verifies deployed full-image SHA-256 and thumbnail availability,
  saves a recovery record in R2, and conditionally switches D1 to static paths.
  Originals stay available to cached clients for at least 30 days after promotion.
  Each run automatically archives eligible originals after fresh production,
  source-content, ETag, and reference checks. `--dry-run` prevents all writes;
  `--prune-backups` enables backup retention. Failures and content
  mismatches fail the job; undeployed assets remain pending.
- **`generate-thumbnails.yml`** — thumbnail generation on its own schedule
  independent of the full sync.
- **`ci.yml`** — on every push/PR to `main`: install deps, Vitest, production
  build (which also generates the gitignored `routeTree.gen.ts`), `pnpm typecheck`
  and `pnpm lint` (errors fail the job, warnings don't).

Other one-off / maintenance scripts: `restoreBackupToLocal.ts` (pull a prod
R2 backup into the local D1 for dev), `staticData2DB.ts` (seed local D1 from
`songs/`), `db-query.mjs` (ad hoc D1 queries), `youtube-backfill/*` (fetch →
manual review on `/dev` → push pipeline for YouTube ids, key, capo, tempo and
meter), `audio-analysis/*` (detects tempo, meter and key from the videos),
`push-sheets.ts` (writes sheets edited in `songs/` to production, because the
nightly sync would otherwise replace them; skips what was edited there meanwhile).

---

### Dev tools (`/dev`)

One page (`src/web/features/DevTools`) with a theme editor, color tuning, the
song review and the `package.json` commands. The theme editor (`theme/`) shows
the app itself in frames and finds the variable of `main.css` behind a click. The route imports it only when
`import.meta.env.DEV`, so a build contains none of it; `ci.yml` checks that.
Its backend can't be the Worker, which has no access to files or processes:
the Vite plugin `scripts/dev/dev-tools.ts` answers `/__dev/*` in the dev server,
for this computer only. `src/lib/contracts/dev-commands.ts` lists every command
and whether the page may run it; writing to production needs a fresh preview.

---

## 7. Build & deploy

- **Dev**: `vite` dev server, Cloudflare's Vite plugin (`@cloudflare/vite-plugin`)
  running the Worker code in-process so `/api/*` behaves like production.
- **Build**: `vite build` → `dist/client` (the SPA assets Wrangler serves).
- **Check**: `tsc -b && vite build && wrangler deploy --dry-run` — a deploy
  is only ever attempted after a full build succeeds.
- **Deploy**: `pnpm run build && wrangler deploy` — ships the SPA assets and
  the Worker (incl. D1 bindings, R2, KV, the `SessionSync` DO migration, and
  the illustration queue) as one unit.
- **DB migrations**: Drizzle Kit generates SQL under `drizzle/`; applied via
  `wrangler d1 migrations apply` (local or remote) rather than
  `drizzle-kit push`, so schema changes are reviewable, ordered files.
- **Triggers exist only in migrations.** Drizzle's schema can't describe
  SQLite triggers, so the revision-history guards (`0008`, `0012`) and the
  cache watermarks (`0017`) are hand-written SQL appended to migrations. The
  database is correct only when built by replaying `drizzle/`; never build or
  sync it with `drizzle-kit push`, which would silently drop them.
  Maintenance scripts that disable version triggers
  (`scripts/shared/version-maintenance.ts`) keep the `*_bumps_*` cache
  triggers enabled.
- Migrations are applied by hand (`pnpm run db:migrate:remote`), separately
  from the Git-triggered deploy.

---

## 8. A few cross-cutting design choices worth knowing up front

- **One Worker, no API gateway** — asset routing config decides SPA vs API,
  not application code.
- **JSend everywhere** — every API response is `{status: success|fail|error, ...}`,
  handled centrally so individual routes stay terse.
- **Two independent offline layers** — Workbox for the app shell, IndexedDB
  records for data — deliberately never merged into one cache.
- **Type-only cross-boundary imports** — the pattern used for
  `worker/api-client.ts` (import types, never values, across the
  worker/web boundary) is what keeps server-only dependencies out of the
  client bundle; worth following for any new cross-boundary type sharing.
- **Immutable-record + current-pointer** shape repeated across the schema
  (`song.currentVersionId`, `song.currentIllustrationId`) rather than
  mutating rows in place — preserves history/audit trail for free.
