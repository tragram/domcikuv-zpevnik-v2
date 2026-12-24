// @vitest-environment happy-dom
// @vitest-environment-options {"url":"https://example.test/"}
// The whole offline behavior: real queries and real IndexedDB transactions
// against a small fake server, over several starts and tabs of the app.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { set } from "idb-keyval";
import { QueryObserver, type QueryObserverOptions } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const sheet = (id: string, versionId: string, extra = {}) => ({
  id, versionId, versionRevision: 1, versionStatus: "published", isOfficial: true, officialVersionId: versionId,
  title: id, artist: "A", chordpro: "x", externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01", ...extra,
});
const entry = (songId: string) => ({ songId, pinnedVersionId: "v1", keyIndex: 3, capo: 2 });
const books = [{ user: "u2", name: "Other", nickname: "other", image: "", songIds: ["s2"] }];
type Entry = ReturnType<typeof entry>;
type Sent = { userId: string; changes: (Partial<Entry> & { songId: string; kind: string; changedAgo: number })[] };
const server = {
  up: true, user: "u1" as string | null, favorites: [entry("s1")], books, log: [] as string[],
  /** Requests with changes of the songbook. */
  sent: [] as Sent["changes"][], refuse: undefined as (() => Response) | undefined, beforeAnswer: async () => {},
};

const ok = (data: unknown) => Response.json({ status: "success", data });
const fail = (status: number, code: string) => Response.json({ status: "fail", failData: { message: code, code } }, { status });
async function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), "https://example.test");
  if (!server.up) throw new TypeError("Failed to fetch");
  if (url.pathname === "/__online_check") return new Response(null);
  server.log.push(`${init?.method ?? "GET"} ${url.pathname}`);
  const { user } = server;
  switch (url.pathname) {
    case "/api/auth/get-session":
      return Response.json(user && { session: { id: "x", token: "SECRET-TOKEN" }, user: { id: user, name: user } });
    case "/api/auth/sign-out":
      server.user = null;
      return Response.json({ success: true });
    case "/api/favorites":
    case "/api/editor/submissions":
      if (!user) return fail(401, "AUTH_REQUIRED");
      if (url.searchParams.get("userId") !== user) return fail(409, "ACCOUNT_CHANGED");
      return ok(url.pathname.endsWith("favorites") ? server.favorites : []);
    case "/api/favorites/changes": {
      const { userId, changes } = JSON.parse(String(init?.body)) as Sent;
      if (!user) return fail(401, "AUTH_REQUIRED");
      if (userId !== user) return fail(409, "ACCOUNT_CHANGED");
      server.sent.push(changes);
      if (server.refuse) return server.refuse();
      for (const { songId, kind, changedAgo: _, ...fields } of changes) {
        const old = server.favorites.find((e) => e.songId === songId);
        server.favorites = server.favorites.filter((e) => e !== old);
        if (kind === "add" || (kind === "edit" && old)) server.favorites.push({ ...(old ?? entry(songId)), ...fields });
      }
      const data = { entries: server.favorites, gone: [] };
      await server.beforeAnswer();
      return ok(data);
    }
    case "/api/songs/songbooks": return ok(server.books);
    case "/api/favorites/of/u2": return ok([entry("s2")]);
    case "/api/songs/fetch/s1/draft": return ok(sheet("s1", "draft", { versionStatus: "pending" }));
    case "/api/songs/fetch/s1/old": return ok(sheet("s1", "old"));
    case "/api/songs/fetch/s1/gone": return fail(404, "SONG_NOT_FOUND");
    case "/api/songs/incremental":
      return ok({ songs: [], songDBVersion: "v", lastUpdateAt: "T2", isIncremental: true });
    case "/api/songs":
      return ok({ songs: [sheet("s1", "v1"), sheet("s2", "v1")], songDBVersion: "v", lastUpdateAt: "T1", isIncremental: false });
  }
  throw new Error(`Unexpected request: ${url}`);
}

const goOnline = (up: boolean) => {
  server.up = up;
  Object.defineProperty(navigator, "onLine", { value: up, configurable: true });
  window.dispatchEvent(new Event(up ? "online" : "offline"));
};

const tabs: { close: () => void }[] = [];
/** Opens the app: new module instances over the same device storage. */
async function open({ online = true } = {}) {
  vi.resetModules();
  const { queryClient: cache, cacheRestored } = await import("./query-client");
  const user = await import("../hooks/use-user-data");
  const songs = await import("../hooks/use-songDB");
  const service = await import("../services/song-service");
  const auth = await import("./auth-client");
  const records = await import("./offline-records");
  const account = await import("./account");
  const changes = await import("./songbook-changes");
  const filters = (await import("../features/SongView/hooks/filterSettingsStore")).useFilterSettingsStore;
  await cacheRestored;
  cache.mount();
  const see = () => ({
    user: account.accountUserId(cache) ?? null,
    songbook: changes.getSongbook(cache, "u1")?.length,
    songs: cache.getQueryData<unknown[]>(["songs"])?.length,
    books: cache.getQueryData<unknown[]>(["publicSongbooks"])?.length,
  });
  const restored = see();
  // What the first page does on every start.
  await Promise.all([
    cache.prefetchQuery(songs.songsQueryOptions()),
    cache.prefetchQuery({ ...user.sessionQueryOptions(), staleTime: 0 }),
    cache.prefetchQuery(songs.publicSongbooksQueryOptions()),
  ]);
  const id = account.accountUserId(cache);
  if (id) await Promise.all([
    cache.prefetchQuery(user.favoritesQueryOptions(id)),
    cache.prefetchQuery(user.submissionsQueryOptions(id)),
  ]);
  const stops: (() => void)[] = [];
  const watch = (options: unknown) => { stops.push(new QueryObserver(cache, options as QueryObserverOptions).subscribe(() => {})); };
  const saved = async () => (await records.readRecords()).map(({ queryKey }) => records.recordName(queryKey)).sort();
  const keys = () => Object.fromEntries((changes.getSongbook(cache, "u1") ?? []).map((e) => [e.songId, e.keyIndex]));
  const change = (songId: string, kind: "add" | "edit" | "remove", keyIndex?: number) =>
    changes.changeSongbook(cache, "u1", { songId, kind, ...(keyIndex !== undefined && { keyIndex }) });
  const waiting = async () => (await records.readWaitingChanges("u1"))?.length;
  const tab = { cache, user, service, auth, records, account, filters, see, restored, watch, saved,
    keys, change, waiting, send: () => changes.sendSongbookChanges(cache), changes,
    close: () => { stops.forEach((stop) => stop()); cache.unmount(); cache.clear(); } };
  tabs.push(tab);
  expect(online).toBe(server.up);
  return tab;
}

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("fetch", vi.fn(answer));
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01") });
  Object.assign(server, { user: "u1", favorites: [entry("s1")], books, log: [], sent: [], refuse: undefined, beforeAnswer: async () => {} });
  goOnline(true);
  localStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  tabs.splice(0).forEach((tab) => tab.close());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const everything = { user: "u1", songbook: 1, songs: 2, books: 1 };

it("shows everything on every offline start, however many there are", async () => {
  const first = await open();
  expect(first.see()).toEqual(everything);
  expect(JSON.stringify(await first.records.readRecords())).not.toContain("SECRET-TOKEN");
  goOnline(false);
  for (const day of ["2026-12-03", "2026-12-05", "2027-06-01"]) {
    vi.setSystemTime(new Date(day));
    const tab = await open({ online: false });
    expect(tab.restored).toEqual(everything);
    // Every refresh has failed by now.
    expect(tab.see()).toEqual(everything);
  }
});

it("refreshes old data after reconnecting, also when it started offline", async () => {
  await open();
  goOnline(false);
  vi.setSystemTime(new Date("2026-12-03"));
  const tab = await open({ online: false });
  tab.watch(tab.user.favoritesQueryOptions("u1"));
  await vi.waitFor(() => expect(tab.cache.isFetching()).toBe(0));
  server.favorites = [entry("s1"), entry("s2")];
  server.log = [];
  goOnline(true);
  await vi.waitFor(() => expect(tab.see().songbook).toBe(2));
  expect(server.log).toContain("GET /api/favorites");
});

it("keeps showing the songbook when the login expires, but not as someone logged in", async () => {
  await open();
  server.user = null;
  vi.setSystemTime(new Date("2027-04-01"));
  const expired = await open();
  // The other public songbooks and songs still refresh; the account asks for nothing.
  expect(expired.see()).toEqual(everything);
  expect(server.log.filter((line) => line === "GET /api/favorites")).toHaveLength(1);
  expect(await expired.user.getUserData()).toBeNull();
  expect(await expired.user.refreshUserData()).toBeNull();

  goOnline(false);
  const tab = await open({ online: false });
  expect(tab.restored).toEqual(everything);
  expect(tab.account.isLoginExpired(tab.cache)).toBe(true);

  server.user = "u1";
  goOnline(true);
  expect((await tab.user.refreshUserData())?.favoriteIds.size).toBe(1);
  expect(tab.account.isLoginExpired(tab.cache)).toBe(false);
});

it("lets someone whose login has expired remove their data", async () => {
  await open();
  server.user = null;
  vi.setSystemTime(new Date("2027-04-01"));
  const tab = await open();
  await tab.auth.logoutUser();
  expect(tab.see()).toMatchObject({ user: null, songbook: undefined, songs: 2 });
  expect(await tab.saved()).not.toContain('["favorites","u1"]');
});

it("doesn't save a draft before it knows whose it is", async () => {
  server.user = null;
  const tab = await open();
  await tab.cache.fetchQuery(tab.service.singleSongQueryOptions("s1", "draft"));
  await tab.cache.fetchQuery(tab.service.singleSongQueryOptions("s1", "old"));
  const saved = await tab.saved();
  expect(saved).toContain('["song","fetch","s1","old"]');
  expect(saved).not.toContain('["song","fetch","s1","draft"]');
});

it("removes the account's data in every tab after logging out", async () => {
  const [a, b] = [await open(), await open()];
  for (const versionId of ["draft", "old"])
    await a.cache.fetchQuery(a.service.singleSongQueryOptions("s1", versionId));
  b.cache.setQueryData(["usersAdmin"], ["someone@example.test"]);
  b.filters.setState({ onlyFavorites: true, selectedSongbookId: "u1" });
  expect(await a.saved()).toContain('["song","fetch","s1","draft"]');

  await a.auth.logoutUser();
  expect(a.see()).toMatchObject({ user: null, songbook: undefined, songs: 2 });
  await vi.waitFor(() => expect(b.see()).toMatchObject({ user: null, songbook: undefined, songs: 2 }));
  expect(b.cache.getQueryData(["usersAdmin"])).toBeUndefined();
  expect(b.filters.getState()).toMatchObject({ onlyFavorites: false, selectedSongbookId: null });

  // An answer to the previous account that arrives only now is not saved.
  await b.records.saveDownload(["favorites", "u1"], [entry("s1")], { requestedAt: Date.now(), owner: "u1" });
  expect(await a.saved()).toEqual(['["publicSongbooks"]', '["session"]', '["song","fetch","s1","old"]', '["songs"]']);
  expect((await open()).restored).toMatchObject({ user: null, songbook: undefined, songs: 2 });
});

it("replaces the account's data when someone else logs in", async () => {
  const tab = await open();
  server.user = "u2";
  // The songbook refresh notices the change before the login check does.
  tab.watch(tab.user.sessionQueryOptions());
  await expect(tab.cache.fetchQuery({ ...tab.user.favoritesQueryOptions("u1"), staleTime: 0, retry: false }))
    .rejects.toMatchObject({ code: "ACCOUNT_CHANGED" });
  await vi.waitFor(() => expect(tab.see()).toMatchObject({ user: "u2", songbook: undefined }));
  expect(await tab.saved()).not.toContain('["favorites","u1"]');
});

it("survives a storage that can't be read at one start", async () => {
  await open();
  goOnline(false);
  const working = indexedDB;
  vi.stubGlobal("indexedDB", { open: () => { throw new Error("Storage is broken"); } });
  expect((await open({ online: false })).restored.songs).toBeUndefined();
  vi.stubGlobal("indexedDB", working);
  expect((await open({ online: false })).restored).toEqual(everything);
});

it("hands downloads to other tabs and keeps the later answer", async () => {
  const [a, b] = [await open(), await open()];
  const key = ["favorites", "u1"];
  const save = (requestedAt: number, ids: string[]) =>
    a.records.saveDownload(key, ids.map(entry), { requestedAt, owner: "u1" });
  vi.setSystemTime(Date.now() + 10_000);
  expect(await save(Date.now(), ["s1", "s2"])).toHaveLength(2);
  await vi.waitFor(() => expect(b.see().songbook).toBe(2));
  // Requested earlier, answered later.
  expect(await save(Date.now() - 5_000, [])).toHaveLength(2);

  // An accepted change isn't undone by an answer requested before it.
  server.favorites = [entry("s1"), entry("s2")];
  const requestedAt = Date.now();
  vi.setSystemTime(requestedAt + 1_000);
  await a.change("s1", "remove");
  await a.send();
  await vi.waitFor(() => expect(b.see().songbook).toBe(1));
  expect(await a.waiting()).toBe(0);
  expect(await save(requestedAt, ["s1", "s2"])).toHaveLength(1);
});

it("keeps changes made offline through a restart and sends the result once", async () => {
  await open();
  goOnline(false);
  const offline = await open({ online: false });
  const done = [offline.change("s1", "edit", 5), offline.change("s1", "edit", 6), offline.change("s2", "add", 1), offline.change("s2", "edit", 2)];
  expect(offline.keys()).toEqual({ s1: 6, s2: 2 }); // at once, not after saving
  await Promise.all(done);
  await offline.send();
  offline.close();

  vi.setSystemTime(Date.now() + 60_000);
  const restarted = await open({ online: false });
  expect(restarted.keys()).toEqual({ s1: 6, s2: 2 });
  expect(server.sent).toEqual([]);

  goOnline(true);
  await restarted.send();
  expect(server.sent).toEqual([[
    { songId: "s1", kind: "edit", keyIndex: 6, changedAgo: expect.closeTo(60_000, -2) },
    { songId: "s2", kind: "add", keyIndex: 2, changedAgo: expect.closeTo(60_000, -2) },
  ]]);
  expect(await restarted.waiting()).toBe(0);
  expect(restarted.keys()).toEqual({ s1: 6, s2: 2 });
  await restarted.send();
  expect(server.sent).toHaveLength(1);
});

it("sends by itself at start, after reconnecting and when the page is hidden", async () => {
  await open();
  goOnline(false);
  await (await open({ online: false })).change("s1", "edit", 5);
  goOnline(true);
  const tab = await open();
  tab.changes.startSendingChanges(tab.cache);
  await tab.cache.fetchQuery({ ...tab.user.sessionQueryOptions(), staleTime: 0 });
  await vi.waitFor(() => expect(server.favorites[0].keyIndex).toBe(5));

  goOnline(false);
  await tab.change("s1", "edit", 7);
  goOnline(true);
  await vi.waitFor(() => expect(server.favorites[0].keyIndex).toBe(7));
  await vi.waitFor(async () => expect(await tab.waiting()).toBe(0));
  await tab.send();

  await tab.change("s1", "edit", 8);
  const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  hidden.mockRestore();
  await vi.waitFor(() => expect(server.favorites[0].keyIndex).toBe(8));
  await vi.waitFor(async () => expect(await tab.waiting()).toBe(0));
});

it("doesn't lose a change made while the previous one is being sent", async () => {
  const tab = await open();
  await tab.change("s1", "edit", 5);
  // The frozen clock gives both the same time.
  server.beforeAnswer = async () => { server.beforeAnswer = async () => {}; await tab.change("s1", "edit", 6); };
  await tab.send();
  expect(server.sent.map(([change]) => change.keyIndex)).toEqual([5, 6]);
  expect(tab.keys()).toEqual({ s1: 6 });
  expect(await tab.waiting()).toBe(0);
});

it("shows and combines changes from several tabs", async () => {
  const [a, b] = [await open(), await open()];
  await a.change("s1", "edit", 5);
  await vi.waitFor(() => expect(b.keys()).toEqual({ s1: 5 }));
  await b.change("s2", "add", 1);
  await vi.waitFor(() => expect(a.keys()).toEqual({ s1: 5, s2: 1 }));
  await Promise.all([a.send(), b.send()]);
  expect(server.favorites.map((e) => e.keyIndex)).toEqual([5, 1]);
  await vi.waitFor(async () => expect([await a.waiting(), a.cache.getQueryData(["songbookChanges", "u1"])]).toEqual([0, []]));
});

it("keeps changes when the server fails, and drops only those it refuses", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const tab = await open();
  await tab.change("s1", "edit", 5);
  server.refuse = () => new Response("", { status: 500 });
  await tab.send();
  expect([await tab.waiting(), tab.keys()]).toEqual([1, { s1: 5 }]);
  server.refuse = () => fail(400, "VALIDATION_ERROR");
  await tab.send();
  expect([await tab.waiting(), tab.keys()]).toEqual([0, { s1: 3 }]);
});

it("keeps changes until the same person logs in again", async () => {
  const tab = await open();
  tab.watch(tab.user.sessionQueryOptions());
  server.user = null;
  await tab.change("s1", "edit", 5);
  await tab.send(); // finds out that the login has expired
  await vi.waitFor(() => expect(tab.account.isLoginExpired(tab.cache)).toBe(true));
  await tab.change("s1", "edit", 6);
  expect(tab.keys()).toEqual({ s1: 6 });
  await tab.send();
  tab.close();

  server.user = "u2";
  const other = await open();
  await other.send();
  expect(server.sent).toEqual([]);
  // The other person logs out, which must not touch changes that aren't theirs.
  await other.auth.logoutUser();
  expect(await other.waiting()).toBe(1);
  other.close();

  server.user = "u1";
  const back = await open();
  await back.send();
  expect(server.sent.map(([change]) => change.keyIndex)).toEqual([6]);
  expect(back.keys()).toEqual({ s1: 6 });
});

it("counts what logging out would lose, and logging out deletes it", async () => {
  const tab = await open();
  await tab.change("s1", "edit", 5);
  expect(await tab.changes.countUnsentChanges(tab.cache)).toBe(0);
  await tab.change("s1", "edit", 6);
  server.refuse = () => new Response("", { status: 500 });
  expect(await tab.changes.countUnsentChanges(tab.cache)).toBe(1);
  await tab.auth.logoutUser();
  expect(await tab.waiting()).toBe(0);
});

it("sends changes that the device couldn't save", async () => {
  const tab = await open();
  const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => { throw new DOMException("Full", "QuotaExceededError"); });
  await tab.change("s1", "edit", 5);
  expect(await tab.waiting()).toBe(0);
  await tab.send();
  expect(server.sent).toHaveLength(1);
  expect(tab.keys()).toEqual({ s1: 5 });
  // Once saving works again, it catches up.
  await tab.change("s1", "edit", 6);
  put.mockRestore();
  await tab.change("s2", "add", 1);
  expect([await tab.waiting(), tab.keys()]).toEqual([2, { s1: 6, s2: 1 }]);
});

it("shows the text of a version saved offline", async () => {
  const tab = await open();
  await tab.cache.fetchQuery(tab.service.singleSongQueryOptions("s1", "old"));
  goOnline(false);
  await tab.changes.changeSongbook(tab.cache, "u1", { songId: "s1", kind: "edit", pinnedVersionId: "old" });
  expect(tab.changes.getSongbook(tab.cache, "u1")).toMatchObject([{ songId: "s1", keyIndex: 3, pinnedVersionId: "old", song: { versionId: "old" } }]);
  await tab.changes.changeSongbook(tab.cache, "u1", { songId: "s1", kind: "edit", pinnedVersionId: "v1" });
  expect(tab.changes.getSongbook(tab.cache, "u1")![0].song).toBeUndefined();
});

it("recovers from data saved while the clock was wrong", async () => {
  vi.setSystemTime(new Date("2030-01-01"));
  await open();
  vi.setSystemTime(new Date("2026-12-01"));
  server.favorites = [];
  const tab = await open();
  expect(tab.restored).toEqual(everything);
  expect(tab.see()).toMatchObject({ songbook: 0, songs: 2 });
  expect(server.log.filter((line) => line === "GET /api/songs")).toHaveLength(2);
});

it("deletes a sheet that the server removed, but not because of a failed request", async () => {
  const tab = await open();
  const options = ["gone", "old"].map((versionId) => tab.service.singleSongQueryOptions("s1", versionId));
  await tab.records.saveDownload(options[0].queryKey, sheet("s1", "gone"), { requestedAt: 1 });
  await tab.cache.fetchQuery(options[1]);
  await expect(tab.cache.fetchQuery({ ...options[0], retry: false })).rejects.toMatchObject({ code: "SONG_NOT_FOUND" });
  goOnline(false);
  await tab.cache.fetchQuery({ ...options[1], staleTime: 0, retry: false }).catch(() => {});
  const next = await open({ online: false });
  expect(next.service.getCachedSongVersion(next.cache, "s1", "gone")).toBeUndefined();
  expect(next.service.getCachedSongVersion(next.cache, "s1", "old")).toBeDefined();
});

it("keeps only the most recently opened sheets", async () => {
  const tab = await open();
  await tab.cache.fetchQuery(tab.user.songbookEntriesQueryOptions("u2"));
  for (let i = 0; i < 103; i++) {
    vi.setSystemTime(Date.now() + 1);
    await tab.records.saveDownload(["song", "fetch", "s1", `v${i}`], sheet("s1", `v${i}`), { requestedAt: Date.now() });
  }
  const saved = await tab.saved();
  expect(saved.filter((name) => name.startsWith('["song",'))).toHaveLength(100);
  expect(saved).not.toContain('["song","fetch","s1","v2"]');
  expect(saved).toContain('["song","fetch","s1","v3"]');
  expect(saved).toContain('["songbookEntries","u2"]');
});

it("saves all of a transaction or nothing", async () => {
  const { records, saved } = await open();
  const { transact } = await import("./offline-store");
  const before = await saved();
  await expect(transact("readwrite", async (all) => {
    for (const name of await all.names()) all.remove(name);
    throw new Error("Failed in the middle");
  })).rejects.toThrow("Failed in the middle");
  expect(await saved()).toEqual(before);
  await expect(records.replaceEverything([() => "can't be saved"] as never, { requestedAt: 1 })).rejects.toThrow();
  expect(await saved()).toEqual(before);
});

it("shows the songs of the previous app version until the first download", async () => {
  await set("reactQuery", { buster: "v2", clientState: { queries: [{ queryKey: ["songs"], state: { data: [sheet("s1", "v1")] } }] } });
  goOnline(false);
  expect((await open({ online: false })).see()).toMatchObject({ user: null, songs: 1 });
  goOnline(true);
  expect((await open()).see()).toEqual(everything);
  expect(server.log).toContain("GET /api/songs");
});
