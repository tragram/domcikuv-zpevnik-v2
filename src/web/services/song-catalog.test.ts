import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SongDataApi } from "src/lib/contracts/api-types";

const DAY = 24 * 60 * 60_000;
const song = (versionId: string, extra = {}): SongDataApi => ({
  id: "song", versionId, title: "Song", artist: "Artist", chordpro: versionId, officialVersionId: versionId,
  externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01", ...extra,
});
const answer = (songs: SongDataApi[], lastUpdateAt: string, isIncremental: boolean, songDBVersion = "v1") =>
  Response.json({ status: "success", data: { songs, songDBVersion, lastUpdateAt, isIncremental } });

const fetch = vi.fn<typeof globalThis.fetch>();
const requests = () => fetch.mock.calls.map(([url]) => String(url));

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("fetch", fetch);
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01") });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fetch.mockReset();
});

it("reuses the downloaded catalog until it is an hour old", async () => {
  vi.stubEnv("DEV", false);
  const { songsQueryOptions } = await import("~/hooks/use-songDB");
  const cache = new QueryClient();
  const options = songsQueryOptions();
  fetch.mockImplementation(async () => answer([], "2026-01-02", true));
  cache.setQueryData(options.queryKey, [], { updatedAt: Date.now() - 59 * 60_000 });
  await cache.fetchQuery(options);
  expect(fetch).not.toHaveBeenCalled();

  cache.setQueryData(options.queryKey, [], { updatedAt: Date.now() - 60 * 60_000 });
  await cache.fetchQuery(options);
  await cache.fetchQuery(options);
  expect(fetch).toHaveBeenCalledOnce();
});

it("downloads everything once, then only changes, and everything again after a reset or 30 days", async () => {
  const { fetchSongs } = await import("./song-service");
  const { readCatalog } = await import("~/lib/offline-records");
  const cache = new QueryClient();
  const other = song("other", { id: "other" });

  fetch.mockResolvedValueOnce(answer([song("a"), other], "T1", false));
  expect(await fetchSongs(cache)).toEqual([song("a"), other]);
  fetch.mockResolvedValueOnce(answer([song("b"), { ...other, updateStatus: "deleted" }], "T2", true));
  expect(await fetchSongs(cache)).toEqual([song("b")]);
  fetch.mockResolvedValueOnce(answer([], "T3", true));
  expect(await fetchSongs(cache)).toEqual([song("b")]);
  expect((await readCatalog())?.sync).toMatchObject({ version: "v1", lastUpdate: "T3" });

  // An admin reset the song DB version: the server answers with everything.
  fetch.mockResolvedValueOnce(answer([other], "T4", false, "v2"));
  expect(await fetchSongs(cache)).toEqual([other]);

  vi.setSystemTime(Date.now() + 31 * DAY);
  fetch.mockResolvedValueOnce(answer([song("c")], "T5", false, "v2"));
  expect(await fetchSongs(cache)).toEqual([song("c")]);

  expect(requests().map((url) => url.includes("incremental"))).toEqual([false, true, true, true, false]);
  expect(requests()[2]).toContain("lastUpdateAt=T2");
  expect(requests()[3]).toContain("songDBVersion=v1");
});

it("never moves the sync position without the songs that belong to it", async () => {
  const { fetchSongs } = await import("./song-service");
  const { readCatalog } = await import("~/lib/offline-records");
  const cache = new QueryClient();
  fetch.mockResolvedValueOnce(answer([song("old")], "T1", false));
  await fetchSongs(cache);

  // Two overlapping checks; the one with an older answer finishes last.
  let finishOlder!: (response: Response) => void;
  fetch.mockReturnValueOnce(new Promise((resolve) => { finishOlder = resolve; }));
  const older = fetchSongs(cache);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  vi.setSystemTime(Date.now() + 1000);
  fetch.mockResolvedValueOnce(answer([song("new")], "T3", true));
  await fetchSongs(cache);
  finishOlder(answer([], "T2", true));
  expect(await older).toEqual([song("new")]);

  fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await expect(fetchSongs(cache)).rejects.toThrow("Failed to fetch");
  expect(await readCatalog()).toMatchObject({ songs: [song("new")], sync: { lastUpdate: "T3" } });
});

it("refreshes songbooks only when another version becomes official", async () => {
  const { fetchSongs } = await import("./song-service");
  const cache = new QueryClient();
  const books = [["favorites", "viewer"], ["songbookEntries", "friend"]];
  for (const key of books) cache.setQueryData(key, []);
  const outdated = () => books.map((key) => cache.getQueryState(key)?.isInvalidated);

  fetch.mockResolvedValueOnce(answer([song("a")], "T1", false));
  await fetchSongs(cache);
  fetch.mockResolvedValueOnce(answer([song("a", { title: "Fixed" }), song("x", { id: "new" })], "T2", true));
  await fetchSongs(cache);
  expect(outdated()).toEqual([false, false]);

  fetch.mockResolvedValueOnce(answer([song("b")], "T3", true));
  await fetchSongs(cache);
  expect(outdated()).toEqual([true, true]);
});

it("repairs only after a successful download", async () => {
  const { fetchSongs, repairOfflineData } = await import("./song-service");
  const records = await import("~/lib/offline-records");
  fetch.mockResolvedValueOnce(answer([song("a")], "T1", false));
  await fetchSongs(new QueryClient());
  await records.saveDownload(["songbookEntries", "friend"], [], { requestedAt: 1 });
  const names = async () => (await records.readRecords()).map(({ queryKey }) => records.recordName(queryKey)).sort();

  fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await expect(repairOfflineData()).rejects.toThrow("Failed to fetch");
  expect(await names()).toEqual(['["songbookEntries","friend"]', '["songs"]']);

  fetch.mockResolvedValueOnce(answer([song("b")], "T2", false));
  await repairOfflineData();
  expect(await names()).toEqual(['["songs"]']);
  expect((await records.readCatalog())?.songs).toEqual([song("b")]);
});
