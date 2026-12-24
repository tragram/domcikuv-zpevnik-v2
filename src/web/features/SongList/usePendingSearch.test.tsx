// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SongDataApi } from "src/lib/contracts/api-types";
import { SongData } from "src/lib/songData";
import type { UserData } from "~/hooks/use-user-data";
import { pendingSongsQueryOptions } from "~/services/song-service";
import { useQueryStore } from "./searchStore";
import { usePendingSearch } from "./usePendingSearch";

vi.mock("src/web/lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }));
vi.mock("~/hooks/use-is-online", () => ({ useIsOnline: () => true, getIsOnline: () => true }));

const pending: SongDataApi = {
  id: "song", versionId: "draft", versionStatus: "pending", title: "Černá káva", artist: "Artist",
  chordpro: "", externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01",
};
const viewer = { profile: { id: "viewer" } } as UserData;

let cache: QueryClient;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  cache = new QueryClient();
  cache.setQueryData(pendingSongsQueryOptions("viewer").queryKey, [pending]);
});
afterEach(() => {
  cache.clear();
  useQueryStore.getState().setQuery("");
  vi.unstubAllGlobals();
});

async function search(query: string, { user = viewer, local = [] as SongData[], score = Infinity } = {}) {
  useQueryStore.getState().setQuery(query);
  function List() {
    const { pendingSongs } = usePendingSearch(user, local, score);
    return <div>{pendingSongs.map((song) => song.title).join(", ")}</div>;
  }
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<QueryClientProvider client={cache}><List /></QueryClientProvider>));
  const text = container.textContent;
  await act(async () => root.unmount());
  return text;
}

it("offers a pending song when local results are missing or only vaguely similar", async () => {
  expect(await search("cerna")).toBe("Černá káva");
  expect(await search("cerna", { score: 0.3 })).toBe("Černá káva");
});

it("stays hidden for short queries, close local matches, duplicates and visitors", async () => {
  expect(await search("ce")).toBe("");
  expect(await search("cerna", { score: 0.01 })).toBe("");
  expect(await search("cerna", { score: 0.3, local: [new SongData(pending)] })).toBe("");
  expect(await search("cerna", { user: null })).toBe("");
});

it("shows a waiting import next to a close local match whenever external search is offered", async () => {
  expect(await search("cerna kava", { score: 0.01 })).toBe("Černá káva");
});

it.each(["cerna kava artist", "artist cerna kava"])("finds a pending song by its title and artist together: %s", async (query) => {
  expect(await search(query)).toBe("Černá káva");
});
