// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import type { SongDataApi } from "src/lib/contracts/api-types";
import { withI18n } from "~/lib/test-i18n";
import { buildSongDB } from "~/services/song-service";
import RandomSong from "./RandomSong";
import { TooltipProvider } from "./ui/tooltip";

vi.mock("~/hooks/use-is-online", () => ({ getIsOnline: () => true, useIsOnline: () => true }));
vi.mock("src/web/lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => vi.fn(),
  Link: ({ params, search, children }: { params: { songId: string }; search: { songbook?: string }; children: ReactNode }) =>
    <a href={`${params.songId}?${search.songbook ?? ""}`}>{children}</a>,
}));
const filters = vi.hoisted(() => ({ selectedSongbookId: null as string | null }));
vi.mock("~/features/SongView/hooks/filterSettingsStore", () => ({ useFilterSettingsStore: () => ({
  ...filters, language: "all", vocalRange: "all", onlyFavorites: false, resetFilters: vi.fn(),
}) }));

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

const sheet = (id: string, extra: Partial<SongDataApi> = {}): SongDataApi => ({
  id, versionId: `${id}-version`, title: id, artist: "Artist", chordpro: "Lyrics", externalSource: null,
  createdAt: "2026-01-01", updatedAt: "2026-01-01", ...extra,
});

async function offered(selectedSongbookId: string | null) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  filters.selectedSongbookId = selectedSongbookId;
  const cache = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  cache.setQueryData(["songs"], [sheet("official")]);
  // The owner's own sheet isn't approved yet, so it's not among everyone's songs.
  const draft = sheet("draft", { versionStatus: "pending", isOfficial: false });
  cache.setQueryData(["songbookEntries", "owner"], [{ songId: "draft", pinnedVersionId: "draft-version", song: draft }]);
  const db = buildSongDB([sheet("official")], [{ user: "owner", name: "Owner", image: "", songIds: new Set(["draft"]) }], null);
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(withI18n(
    <QueryClientProvider client={cache}><TooltipProvider><RandomSong songDB={db} userData={null} /></TooltipProvider></QueryClientProvider>,
  )));
  const link = container.querySelector("a")?.getAttribute("href");
  await act(async () => root.unmount());
  cache.clear();
  return link;
}

it("picks from someone else's open songbook and opens the song as in it", async () => {
  expect(await offered("owner")).toBe("draft?owner");
});

it("picks from everyone's songs otherwise", async () => {
  expect(await offered(null)).toBe("official?");
});
