# YouTube link backfill

A three-step workflow to populate `song_version.youtube_id` (and tidy up `key` /
`capo`) for the existing song catalogue: auto-search candidates, review them by
hand in the browser, then push the changes to the remote DB.

All state lives in a single local file, `youtube-links.json` (git-ignored), so
the process is fully resumable and nothing is written to the DB until you say so.

Env is read from `.dev.vars`: `CF_ACCOUNT_ID` (or `CLOUDFLARE_ACCOUNT_ID`),
`CF_DATABASE_ID`, `CF_API_TOKEN` (needs **D1 read for fetch, D1 write for push**).
No YouTube API key is needed — search scrapes the public results page.

## 1. Fetch + auto-search

```bash
pnpm run yt:fetch
```

Reads every current song from the **remote** DB and finds the first matching
video for any song that doesn't already have a link, by **scraping the public
YouTube results page** (no Data API key, no quota — the Data API's `search.list`
caps at ~100 songs/day, far too little for the whole catalogue). Writes
`youtube-links.json`.

- **Read-only** against the DB.
- **Resumable:** the full migrated catalogue is written before searching, so an
  interrupt leaves a complete file; already-searched songs are never re-searched.
- If YouTube starts returning **429s** (IP rate-limit), the run stops and saves —
  wait a bit and re-run.
- Scraping is **unofficial** and can break if YouTube changes its page markup.

## 2. Review in the browser

Run `pnpm dev` and open <http://localhost:5173/dev?tool=tempo> (tempo and meter)
or <http://localhost:5173/dev?tool=keys> (key, capo and video). All commands on
this page can also be run from there.

Every field is saved on its own. Only **saved** fields are ever pushed; the rest
keeps tracking the DB and is refreshed by the next `yt:fetch`. Every Save is
written to `youtube-links.json` immediately. "Undo save" goes back to the DB value.

"Fine as is" marks a key and capo as right although the recording is in another
key. It is only kept in the review file, until the key or capo changes.

Don't save in the review while `yt:fetch` or `yt:push -- --apply` runs in a
terminal: they write the file they read at the start, and your save would be
lost. Started from `/dev`, they block saving until they finish.

To try things out on a copy, start `pnpm dev` with `SONG_REVIEW_FILE` set to it.

## 3. Push to the remote DB

```bash
pnpm run yt:push            # dry run — shows what would change
pnpm run yt:push -- --apply # actually writes to the REMOTE DB
```

Writes to each song's **current version** row, considering **only saved fields**
and **only where they differ** from fresh DB values (re-read at push time, so a
song edited since the fetch is never clobbered on a stale version).

When the **key** changes, the inline chords are **transposed** to the new key
(using the app's own chord logic), and `range` / `startMelody` are transposed to
match. The source key is the current DB key, or a best-effort guess from the
first chord; if neither is available the key label is updated but the chords are
left as-is (flagged in the preview).
