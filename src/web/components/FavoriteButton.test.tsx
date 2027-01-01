// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { SongData } from "src/lib/songData";
import type { WaitingChange } from "~/lib/songbook-changes";
import { toast } from "sonner";
import { withI18n } from "~/lib/test-i18n";
import { FavoriteButton, useToggleFavorite } from "./FavoriteButton";

vi.mock("~/hooks/use-is-online", () => ({ getIsOnline: () => true, useIsOnline: () => true }));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));

/** What was changed; offline.test.ts covers how it gets to the server. */
const waiting = (cache: QueryClient) =>
  cache.getQueryData<WaitingChange[]>(["songbookChanges", "viewer"])?.map(({ changedAt: _, ...change }) => change);

it.each([
  { pinnedVersionId: "displayed", filled: true, action: undefined },
  { pinnedVersionId: "other", filled: false, action: "view" },
  { pinnedVersionId: "other", filled: false, action: "save" },
  { pinnedVersionId: undefined, filled: false, action: undefined },
])("handles the song header heart for saved version $pinnedVersionId and action $action", async ({ pinnedVersionId, filled, action }) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const cache = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  cache.setQueryData(["favorites", "viewer"], pinnedVersionId ? [{ songId: "song", pinnedVersionId, keyIndex: null, capo: null }] : []);
  const song = new SongData({ id: "song", versionId: "displayed", title: "Song", artist: "Artist", chordpro: "Lyrics",
    externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" });
  const rootRoute = createRootRoute({
    component: () => <FavoriteButton song={song} userId="viewer" showSavedVersionPrompt />,
  });
  const songRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/song/$songId",
    validateSearch: (search: Record<string, unknown>) => ({ version: typeof search.version === "string" ? search.version : undefined }),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([songRoute]),
    history: createMemoryHistory({ initialEntries: ["/song/song?version=displayed"] }),
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      await router.load();
      root.render(withI18n(<QueryClientProvider client={cache}><RouterProvider router={router} /></QueryClientProvider>));
    });
    expect(!!container.querySelector("svg.lucide-heart.fill-brand")).toBe(filled);
    expect(!!container.querySelector("button svg.lucide-asterisk")).toBe(!!action);
    if (action) {
      const trigger = container.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
      await act(async () => trigger.click());
      expect(router.state.location.search).toEqual({ version: "displayed" });
      const prompt = document.querySelector('[role="dialog"][aria-label="Saved songbook version"]');
      expect(prompt?.textContent).toContain("Your songbook has a different version of this song.");
      const link = prompt!.querySelector<HTMLAnchorElement>("a")!;
      const saveButton = prompt!.querySelector<HTMLButtonElement>("button")!;
      expect(link.getAttribute("href")).toBe("/song/song?version=other");
      expect(saveButton.textContent).toBe("Save this version");

      if (action === "view") {
        await act(async () => link.click());
        expect(router.state.location.search).toEqual({ version: "other" });
        expect(cache.getQueryData(["favorites", "viewer"])).toEqual([{ songId: "song", pinnedVersionId, keyIndex: null, capo: null }]);
      } else {
        await act(async () => {
          saveButton.click();
          await vi.waitFor(() => expect(router.state.location.href).toBe("/song/song"));
        });
        expect(waiting(cache)).toEqual([{ songId: "song", kind: "edit", pinnedVersionId: "displayed" }]);
        expect(container.querySelector("svg.lucide-heart.fill-brand")).not.toBeNull();
      }
      expect(document.querySelector('[aria-label="Saved songbook version"]')).toBeNull();
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    cache.clear();
    vi.unstubAllGlobals();
  }
});

it("brings back the saved key, capo and version when a removal is undone", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const cache = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const saved = { songId: "song", pinnedVersionId: "arrangement", keyIndex: 7, capo: null };
  cache.setQueryData(["favorites", "viewer"], [saved]);
  const song = new SongData({ id: "song", versionId: "displayed", title: "Song", artist: "Artist", chordpro: "[D]Lyrics", capo: 2,
    externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" });
  const container = document.createElement("div");
  const root = createRoot(container);
  const pause = () => new Promise((resolve) => setTimeout(resolve, 10));
  try {
    await act(async () => root.render(withI18n(<QueryClientProvider client={cache}><FavoriteButton song={song} userId="viewer" /></QueryClientProvider>)));
    await act(async () => { container.querySelector("button")!.click(); await pause(); });
    expect(waiting(cache)).toEqual([{ songId: "song", kind: "remove" }]);
    const [message, options] = vi.mocked(toast).mock.lastCall!;
    expect(message).toBe("Removed from your songbook");
    expect(options!.description).toContain("“Song”");
    await act(async () => { (options!.action as unknown as { onClick: () => void }).onClick(); await pause(); });
    expect(waiting(cache)).toEqual([{ kind: "add", ...saved }]);
    expect(container.querySelector("svg.fill-brand")).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    vi.unstubAllGlobals();
  }
});

it.each([true, false])("the heart saves the displayed ID, key and capo when official=%s, and removes them again", async (isOfficial) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const cache = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  cache.setQueryData(["favorites", "viewer"], []);
  const song = new SongData({ id: "song", versionId: "displayed", title: "Song", artist: "Artist", chordpro: "[D]Lyrics", capo: 2,
    externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01", isOfficial });
  function Harness() {
    const favorite = useToggleFavorite(song, "viewer");
    return <button onClick={favorite.toggle}>{favorite.isFavorite ? "Saved" : "Save"}</button>;
  }
  const container = document.createElement("div");
  const root = createRoot(container);
  const click = () => act(async () => {
    container.querySelector("button")!.click();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  try {
    await act(async () => root.render(withI18n(<QueryClientProvider client={cache}><Harness /></QueryClientProvider>)));
    await click();
    expect(container.textContent).toBe("Saved");
    expect(waiting(cache)).toEqual([{ songId: "song", kind: "add", pinnedVersionId: "displayed", keyIndex: 2, capo: 2 }]);
    await click();
    expect(container.textContent).toBe("Save");
    expect(waiting(cache)).toEqual([{ songId: "song", kind: "remove" }]);
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    vi.unstubAllGlobals();
  }
});
