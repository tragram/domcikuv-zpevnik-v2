// @vitest-environment happy-dom
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import { SongData } from "src/lib/songData";
import { Toolbar } from "./Toolbar";

const { Children, none, screen } = vi.hoisted(() => ({
  Children: ({ children }: { children?: ReactNode }) => children,
  none: () => null,
  screen: { width: 1400 },
}));
vi.mock("usehooks-ts", () => ({ useMediaQuery: (query: string) => screen.width >= parseInt(query.match(/\d+/)![0]) }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, search }: { to: string; search?: { version?: string } }) => <a href={`${to}?version=${search?.version}`} />,
  // The address names no version, as when opening a song from the list.
  useSearch: () => ({}),
}));
vi.mock("~/components/RandomSong", () => ({ default: none }));
vi.mock("~/components/ToolbarBase", () => ({ default: Children }));
vi.mock("~/components/ToolbarSettings", () => ({
  ToolbarSettings: ({ children, appSettingsInline }: { children?: ReactNode; appSettingsInline: boolean }) =>
    <>{!appSettingsInline && "[layout][chords]"}{children}</>,
}));
vi.mock("~/components/ui/dropdown-menu", () => ({ DropdownMenuItem: Children, DropdownMenuLabel: none, DropdownMenuSeparator: none }));
vi.mock("~/components/FavoriteButton", () => ({ useToggleFavorite: () => ({ isFavorite: false, toggle: none }) }));
vi.mock("~/hooks/use-songDB", () => ({ useSongDB: () => ({ songDB: { songs: [], languages: {}, songbooks: [] } }) }));
vi.mock("~/features/SongList/Toolbar/SessionView", () => ({ default: () => "[sharing]" }));
vi.mock("../components/ShareSongButton", () => ({ default: () => "[sharing]" }));
vi.mock("../components/SetNicknameDialog", () => ({ SetNicknameDialog: none }));
vi.mock("../components/YoutubeMiniPlayer", () => ({ YoutubeMiniPlayer: none }));
vi.mock("../hooks/useScrollHandler", () => ({ useScrollHandler: () => ({ isToolbarVisible: true }) }));
vi.mock("./LayoutSettings", () => ({ LayoutPresetSwitch: none }));
vi.mock("./songSettings", () => ({ SongSettingsMenu: ({ group }: { group: string }) => `[${group}]` }));
vi.mock("./TransposeSettings", () => ({ KeyMenu: () => "[key]", KeyRow: () => "[key]" }));

const song = new SongData({ id: "song", versionId: "displayed", title: "Song", artist: "Artist", chordpro: "Lyrics",
  externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" });
const render = () => renderToStaticMarkup(withI18n(
  <Toolbar songData={song} userData={null} transpose={{} as never} feedStatus={undefined} fullScreenHandle={{} as never} />,
));

it("opens the displayed version in the editor", () => {
  expect(render()).toContain('href="/edit/$songId?version=displayed"');
});

it.each([400, 800, 1400])("has each setting exactly once, at %i px", (width) => {
  screen.width = width;
  const html = render();
  for (const part of ["[layout]", "[chords]", "[key]", "[sharing]"]) expect(html.split(part)).toHaveLength(2);
  expect(html.match(/aria-label="Enter fullscreen"|>Enter fullscreen</g)).toHaveLength(1);
});
