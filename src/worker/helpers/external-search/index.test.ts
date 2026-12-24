import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { searchAllExternalServices } from ".";

const skorepovaSong = { id: "1", version: 1, data: { slug: "song", author: "Artist", title: "Song", text: "" } };
function env(songs: unknown[]) {
  return { KV: {
    get: async () => songs.length ? { timestamp: Date.now(), version: 1, songs } : null,
    put: async () => {},
  } } as unknown as Env;
}

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("reports sources that are down instead of claiming there are no results", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
  await expect(searchAllExternalServices("song", env([]))).rejects.toMatchObject({ status: 502 });
  await expect(searchAllExternalServices("other", env([skorepovaSong]))).rejects.toMatchObject({ status: 502 });
});

it("keeps the results of the source that works", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
  expect(await searchAllExternalServices("song", env([skorepovaSong]))).toHaveLength(1);
});

it("returns nothing when every source answered and none has the song", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
  expect(await searchAllExternalServices("other", env([skorepovaSong]))).toEqual([]);
});
