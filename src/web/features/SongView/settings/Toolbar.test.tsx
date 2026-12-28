// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import { SongData } from "src/lib/songData";
import { useViewSettingsStore } from "../hooks/viewSettingsStore";
import { Toolbar } from "./Toolbar";

const { Children, none } = vi.hoisted(() => ({
  Children: ({ children }: { children?: ReactNode }) => children,
  none: () => null,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, search }: { to: string; search?: { version?: string } }) => <a href={`${to}?version=${search?.version}`} />,
  // The address names no version, as when opening a song from the list.
  useSearch: () => ({}),
}));
vi.mock("~/components/RandomSong", () => ({ default: none }));
vi.mock("~/components/ToolbarBase", () => ({ default: Children }));
vi.mock("~/components/ToolbarSettings", () => ({ ToolbarSettings: Children }));
vi.mock("~/components/ui/dropdown-menu", () => ({ DropdownMenuItem: Children, DropdownMenuLabel: none, DropdownMenuSeparator: none }));
vi.mock("~/components/FavoriteButton", () => ({ useToggleFavorite: () => ({ isFavorite: false, toggle: none }) }));
vi.mock("~/hooks/use-songDB", () => ({ useSongDB: () => ({ songDB: { songs: [], languages: {}, songbooks: [] } }) }));
vi.mock("../components/ShareSongButton", () => ({ default: none }));
vi.mock("../components/SetNicknameDialog", () => ({ SetNicknameDialog: none }));
vi.mock("../components/YoutubeMiniPlayer", () => ({ YoutubeMiniPlayer: none }));
vi.mock("../hooks/useScrollHandler", () => ({ useScrollHandler: () => ({ isToolbarVisible: true }) }));
vi.mock("./ChordSettingsMenu", () => ({ ChordSettingsButtons: none }));
vi.mock("./LayoutSettings", () => ({ LayoutSettingsToolbar: none }));
vi.mock("./TransposeSettings", () => ({ default: none }));

const song = new SongData({ id: "song", versionId: "displayed", title: "Song", artist: "Artist", chordpro: "Lyrics",
  externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" });

it("opens the displayed version in the editor", () => {
  const html = renderToStaticMarkup(withI18n(
    <Toolbar songData={song} userData={null} transpose={{} as never} feedStatus={undefined} fullScreenHandle={{} as never} />,
  ));
  expect(html).toContain('href="/edit/$songId?version=displayed"');
});

it("says that you share only while you do", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const { setShareSession } = useViewSettingsStore.getState().actions;
  await act(async () => root.render(withI18n(
    <Toolbar songData={song} userData={{ profile: { id: "user", nickname: "reader" } } as never} transpose={{} as never}
      feedStatus={undefined} fullScreenHandle={{} as never} />,
  )));
  expect(container.textContent).toContain("Your nickname: reader");
  await act(async () => setShareSession(true));
  expect(container.textContent).toContain("Sharing as reader");
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
