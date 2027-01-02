// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SongData } from "src/lib/songData";
import { withI18n } from "~/lib/test-i18n";
import { songsQueryOptions } from "~/hooks/use-songDB";
import { useSongTranspose } from "../hooks/useSongTranspose";
import { useViewSettingsStore } from "../hooks/viewSettingsStore";
import SongHeading from "./SongHeading";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(), useRouter: () => ({ invalidate: vi.fn() }),
  Link: ({ to, search, children }: { to: string; search?: Record<string, string>; children: React.ReactNode }) => (
    <a href={`${to}?${new URLSearchParams(search)}`}>{children}</a>
  ),
}));

const song = new SongData({
  id: "song", versionId: "official", title: "Song", artist: "Artist", chordpro: "[D]Lyrics",
  createdAt: "2026-01-01", updatedAt: "2026-01-01", externalSource: null,
  versionStatus: "published", publishedVersionIds: ["official"],
});

let root: Root;
let container: HTMLDivElement;
let cache: QueryClient;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  cache.clear();
  container.remove();
  vi.unstubAllGlobals();
});

const render = (heading: React.ReactNode) => act(async () => root.render(
  withI18n(<QueryClientProvider client={cache}>{heading}</QueryClientProvider>),
));
const capoButton = () =>
  [...container.querySelectorAll("button")].find((button) => button.textContent?.startsWith("Capo:"));

function LoggedOutHeading() {
  const transpose = useSongTranspose(song, null);
  return <SongHeading songData={song} transpose={transpose} />;
}

it("lets someone without a login set a capo on a song that has none", async () => {
  await render(<LoggedOutHeading />);
  expect(capoButton()?.textContent).toBe("Capo: 0");

  await act(async () => capoButton()!.click());
  await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="Raise capo"]')!.click());
  expect(capoButton()?.textContent).toBe("Capo: 1");
  expect(useViewSettingsStore.getState().capos.song).toBe(1);
});

it("doesn't show a capo of 0 in the editor preview, where it can't be changed", async () => {
  await render(<SongHeading songData={song} />);
  expect(container.textContent).not.toContain("Capo");
});

it("links the artist to a search in the song list", async () => {
  await render(<LoggedOutHeading />);
  const artist = container.querySelector<HTMLAnchorElement>('a[href="/?search=Artist"]');
  expect(artist?.textContent).toBe("Artist");
});

it("links every artist, tag, film and original to a search of its own, but not in the editor preview", async () => {
  const tagged = new SongData({ ...song.toJSON(), artist: "Ježek; Werich", tags: "fairy-tale; folk", featuredIn: "Rebelové", originalSong: "Sugar Town" } as never);
  const Heading = () => <SongHeading songData={tagged} transpose={useSongTranspose(tagged, null)} />;
  await render(<Heading />);
  const links = [...container.querySelectorAll("a")].map((link) => [link.textContent, new URL(link.href, "http://x").searchParams.get("search")]);
  expect(links).toEqual([["Ježek", "Ježek"], ["Werich", "Werich"], ["fairy tale", "fairy tale"], ["folk", "folk"], ["Rebelové", "Rebelové"], ["Sugar Town", "Sugar Town"]]);

  await render(<SongHeading songData={tagged} />);
  expect(container.textContent).toContain("fairy tale");
  expect(container.querySelector("a")).toBeNull();
});

it("shows the film only when another song comes from it", async () => {
  const fromFilm = (id: string, featuredIn: string) => ({ ...song.toJSON(), id, featuredIn }) as never;
  const shown = new SongData(fromFilm("song", "Ať žijí duchové!"));
  const Heading = () => <SongHeading songData={shown} transpose={useSongTranspose(shown, null)} />;

  cache.setQueryData(songsQueryOptions().queryKey, [fromFilm("song", "Ať žijí duchové!"), fromFilm("other", "Rebelové")]);
  await render(<Heading />);
  expect(container.textContent).not.toContain("duchové");

  await act(async () => {
    cache.setQueryData(songsQueryOptions().queryKey, [fromFilm("song", "Ať žijí duchové!"), fromFilm("other", "Ať žijí duchové!")]);
    // the cache notifies its observers in the next task
    await new Promise((resolve) => setTimeout(resolve));
  });
  expect(container.textContent).toContain("Ať žijí duchové!");
});

it("doesn't link the artist in the editor preview", async () => {
  await render(<SongHeading songData={song} />);
  expect(container.textContent).toContain("Artist");
  expect(container.querySelector("a")).toBeNull();
});
