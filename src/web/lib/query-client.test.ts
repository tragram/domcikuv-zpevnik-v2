import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { ApiException } from "src/lib/contracts/jsend";
import { watchDownloadedRevisions } from "./offline-sheets";
import { createMutationCache } from "./query-client";

it("shows the newest downloaded revision of a sheet everywhere", async () => {
  const cache = new QueryClient();
  watchDownloadedRevisions(cache);
  const key = ["song", "fetch", "song", "alt"];
  const older = { id: "song", versionId: "alt", versionRevision: 1, chordpro: "old sheet" };
  const newer = { ...older, versionRevision: 2, chordpro: "new sheet" };
  cache.setQueryData(key, older, { updatedAt: 123 });
  cache.setQueryData(["songbookEntries", "owner"], [{ song: older, capo: 2 }]);
  cache.setQueryData(["favorites", "viewer"], [{ song: newer }]);
  expect(cache.getQueryData(key)).toEqual(newer);
  expect(cache.getQueryState(key)?.dataUpdatedAt).toBe(123);
  expect(cache.getQueryData(["songbookEntries", "owner"])).toEqual([{ song: newer, capo: 2 }]);
  // Simulate a slower response completing after the newer songbook sync.
  cache.setQueryData(key, older);
  expect(cache.getQueryData(key)).toEqual(newer);

  const failWith = (error: Error) => cache.fetchQuery({ queryKey: key, retry: false, staleTime: 0,
    queryFn: async () => { throw error; } }).catch(() => {});
  await failWith(new TypeError("Failed to fetch"));
  await failWith(new ApiException("Unexpected response from the server (404)", 404));
  expect(cache.getQueryData(key)).toEqual(newer);
  await failWith(new ApiException("Song not found", 404, "SONG_NOT_FOUND"));
  expect(cache.getQueryData(key)).toBeUndefined();
});

it("shows failed actions once, unless the action shows them itself", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { toast } = await import("sonner");
  const show = vi.spyOn(toast, "error").mockReturnValue("");
  const cache = new QueryClient({ mutationCache: createMutationCache() });
  const fail = (error: Error, options = {}) => cache.getMutationCache()
    .build(cache, { mutationFn: async () => { throw error; }, ...options }).execute(undefined).catch(() => {});

  const rollback = vi.fn();
  await fail(new ApiException("User not found", 404), { onError: rollback });
  expect(rollback).toHaveBeenCalledOnce();
  expect(show).toHaveBeenLastCalledWith("User not found");
  await fail(new TypeError("Failed to fetch"));
  expect(show).toHaveBeenLastCalledWith(expect.stringContaining("connect"));
  expect(show).toHaveBeenCalledTimes(2);

  await fail(new Error("Shown in the dialog"), { meta: { showsOwnError: true } });
  expect(show).toHaveBeenCalledTimes(2);
  vi.restoreAllMocks();
});
