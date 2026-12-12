import { afterEach, expect, it, vi } from "vitest";
import { queryClient } from "src/web/lib/query-client";
import { QueryClient } from "@tanstack/react-query";
import { songsQueryOptions } from "~/hooks/use-songDB";
import { fetchSongs } from "./song-service";
import type { SongDataApi } from "src/lib/contracts/api-types";

afterEach(() => {
  queryClient.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("reuses the downloaded catalog until it is 24 hours old", async () => {
  vi.stubEnv("DEV", false);
  const cache = new QueryClient();
  const options = songsQueryOptions();
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ status: "success", data: {
    songs: [], songDBVersion: "v1", lastUpdateAt: "2026-01-02", isIncremental: true,
  } }));
  vi.stubGlobal("fetch", fetch);
  cache.setQueryData(["songs-meta"], { version: "v1", lastUpdate: "2026-01-01" });
  cache.setQueryData(options.queryKey, [], { updatedAt: Date.now() - 23 * 60 * 60_000 });

  await cache.fetchQuery(options);
  expect(fetch).not.toHaveBeenCalled();

  cache.setQueryData(options.queryKey, [], { updatedAt: Date.now() - 24 * 60 * 60_000 });
  await cache.fetchQuery(options);
  await cache.fetchQuery(options);
  expect(fetch).toHaveBeenCalledOnce();
  expect(String(fetch.mock.lastCall?.[0])).toContain("/incremental");
});

it("downloads the catalog once after a cache reset, then resumes incremental sync", async () => {
  const song: SongDataApi = {
    id: "song", versionId: "official", title: "Song", artist: "Artist", chordpro: "Lyrics",
    externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01",
  };
  const updated = { ...song, publishedVersionIds: ["official"] };
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(JSON.stringify({ status: "success", data: {
    songs: [updated], songDBVersion: "v1", lastUpdateAt: "2026-01-02", isIncremental: false,
  } })));
  vi.stubGlobal("fetch", fetch);
  const songs = await fetchSongs();
  expect(songs).toEqual([updated]);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(String(fetch.mock.calls[0]?.[0])).not.toContain("incremental");
  queryClient.setQueryData(["songs"], songs);
  // Existing devices persist the previous frontend build alongside the DB version.
  queryClient.setQueryData(["songs-meta"], {
    version: "v0", lastUpdate: "2026-01-01", appVersion: "previous-build",
  });
  await fetchSongs();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(String(fetch.mock.calls[1]?.[0])).toContain("incremental");
  expect(String(fetch.mock.calls[1]?.[0])).toContain("songDBVersion=v0");
  await fetchSongs();
  expect(String(fetch.mock.calls[2]?.[0])).toContain("songDBVersion=v1");
});
