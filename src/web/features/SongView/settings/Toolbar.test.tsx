// @vitest-environment happy-dom
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import { SongData } from "src/lib/songData";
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

it("opens the displayed version in the editor", () => {
  const song = new SongData({ id: "song", versionId: "displayed", title: "Song", artist: "Artist", chordpro: "Lyrics",
    externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" });
  const html = renderToStaticMarkup(withI18n(
    <Toolbar songData={song} userData={null} transpose={{} as never} feedStatus={undefined} fullScreenHandle={{} as never} />,
  ));
  expect(html).toContain('href="/edit/$songId?version=displayed"');
});
