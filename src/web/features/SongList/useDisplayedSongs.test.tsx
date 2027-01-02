// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { buildSongDB } from "~/services/song-service";
import type { SongDataApi } from "src/lib/contracts/api-types";
import { useDisplayedSongs } from "./useDisplayedSongs";

vi.mock("~/hooks/use-is-online", () => ({ getIsOnline: () => true, useIsOnline: () => true }));
vi.mock("src/web/lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }));
const state = vi.hoisted(() => ({ query: "", selectedSongbookId: "owner" as string | null, language: "all" }));
vi.mock("~/features/SongView/hooks/filterSettingsStore", () => ({ useFilterSettingsStore: () => ({
  selectedSongbookId: state.selectedSongbookId, language: state.language, vocalRange: "all", onlyFavorites: false,
}) }));
vi.mock("./searchStore", () => ({ useQueryStore: (select: (state: { query: string }) => string) => select(state) }));
vi.mock("./Toolbar/SortMenu", () => ({ useSortSettingsStore: () => ({ field: "title", order: "ascending" }) }));

it("uses the raw official sheet in another owner's book, before and after entries load", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const fetch = vi.fn(() => new Promise<Response>(() => {}));
  vi.stubGlobal("fetch", fetch);
  const cache = new QueryClient();
  const official: SongDataApi = {
    id: "song", versionId: "official", title: "Official sheet", artist: "Artist", chordpro: "Lyrics",
    externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01", publishedVersionIds: ["official"],
  };
  cache.setQueryData(["songs"], [official]);
  const db = buildSongDB([{ ...official, title: "Viewer's pin", versionId: "mine" }],
    [{ user: "owner", name: "Owner", image: "", songIds: new Set(["song"]) }], null);
  function List() {
    const { songs } = useDisplayedSongs(db, null);
    return <div>{songs.map((song) => song.title).join(", ")}</div>;
  }
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<QueryClientProvider client={cache}><List /></QueryClientProvider>));
    expect(container.textContent).toBe("Official sheet");
    await act(async () => {
      cache.setQueryData(["songbookEntries", "owner"], [{ songId: "song", pinnedVersionId: null }]);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(container.textContent).toBe("Official sheet");
    // Only the existing owner-entry request runs; the catalog observer is local.
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    vi.unstubAllGlobals();
  }
});

it("shows all songs when the selected songbook isn't in the list", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const cache = new QueryClient();
  const db = buildSongDB([{
    id: "song", versionId: "official", title: "Official sheet", artist: "Artist", chordpro: "Lyrics",
    externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01",
  }], [], null);
  function List() {
    const { songs, foreignSongbookOwner } = useDisplayedSongs(db, null);
    return <div>{songs.map((song) => song.title).join(", ")}{foreignSongbookOwner}</div>;
  }
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<QueryClientProvider client={cache}><List /></QueryClientProvider>));
    expect(container.textContent).toBe("Official sheet");
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    vi.unstubAllGlobals();
  }
});

it("finds a published song without an official version only in search", async () => {
  state.selectedSongbookId = null;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const cache = new QueryClient();
  const catalog: SongDataApi[] = [{
    id: "song", versionId: "published", isOfficial: false, officialVersionId: null,
    title: "Searchable sheet", artist: "Artist", chordpro: "Lyrics", externalSource: null,
    createdAt: "2026-01-01", updatedAt: "2026-01-01",
  }];
  cache.setQueryData(["songs"], catalog);
  const db = buildSongDB(catalog, [], null);
  function List() {
    const { songs } = useDisplayedSongs(db, null);
    return <div>{songs.map((song) => song.title).join(", ")}</div>;
  }
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<QueryClientProvider client={cache}><List /></QueryClientProvider>));
    expect(container.textContent).toBe("");
    state.query = "Searchable";
    await act(async () => root.render(<QueryClientProvider client={cache}><List /></QueryClientProvider>));
    expect(container.textContent).toBe("Searchable sheet");
  } finally {
    await act(async () => root.unmount());
    state.query = "";
    state.selectedSongbookId = "owner";
    cache.clear();
    vi.unstubAllGlobals();
  }
});

const sheet = (id: string, title: string, artist: string, extra: Partial<SongDataApi> = {}): SongDataApi => ({
  id, versionId: `${id}-version`, title, artist, chordpro: "Lyrics", externalSource: null,
  createdAt: "2026-01-01", updatedAt: "2026-01-01", ...extra,
});

async function displayed(catalog: SongDataApi[], query: string) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  state.selectedSongbookId = null;
  state.query = query;
  const cache = new QueryClient();
  const db = buildSongDB(catalog, [], null);
  const seen = vi.fn<(result: ReturnType<typeof useDisplayedSongs>) => null>(() => null);
  const List = () => seen(useDisplayedSongs(db, null));
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<QueryClientProvider client={cache}><List /></QueryClientProvider>));
  await act(async () => root.unmount());
  cache.clear();
  state.query = "";
  vi.unstubAllGlobals();
  const [result] = seen.mock.lastCall!;
  return { ...result, titles: result.songs.map((song) => song.title) };
}

it.each(["bile klavesy vypsana fixa", "Vypsaná fixa Bílé klávesy"])("finds a song by its title and artist together: %s", async (query) => {
  const catalog = [sheet("a", "Bílé klávesy", "Vypsaná fixa"), sheet("b", "Wonderwall", "Oasis")];
  expect((await displayed(catalog, query)).titles).toEqual(["Bílé klávesy"]);
});

it("lists the songs of a tag by its name in any language, then those with the word in the title", async () => {
  const catalog = [
    sheet("a", "Statistika", "Zdeněk Svěrák; Jaroslav Uhlíř", { tags: "fairy-tale" }),
    sheet("b", "Hádej", "Ondřej Ruml", { tags: "fairy-tale; musical", language: "czech" }),
    sheet("c", "Pohádka o konci", "Někdo"),
    sheet("d", "Pohoda", "Kabát"),
  ];
  const tagged = ["Hádej", "Statistika", "Pohádka o konci"];
  expect((await displayed(catalog, "pohádka")).titles).toEqual(tagged);
  expect((await displayed(catalog, "pohadky")).titles).toEqual(["Hádej", "Statistika"]);
  expect((await displayed(catalog, "fairy tale")).titles).toEqual(["Hádej", "Statistika"]);
  expect((await displayed(catalog, "Svěrák Uhlíř")).titles).toEqual(["Statistika"]);
  // Nobody uses this tag, so it's an ordinary search.
  expect((await displayed([sheet("a", "Folklor", "Někdo")], "folk")).titles).toEqual(["Folklor"]);
  try {
    state.language = "czech";
    expect(await displayed(catalog, "pohádka")).toMatchObject({ titles: ["Hádej"], hiddenCount: 2, betterMatchHidden: false });
  } finally {
    state.language = "all";
  }
});

it("lists the songs of a film and the versions of a song by name", async () => {
  const catalog = [
    sheet("a", "Hajný je lesa pán", "Zdeněk Svěrák", { featuredIn: "Ať žijí duchové!" }),
    sheet("b", "Pramen zdraví", "Zdeněk Svěrák", { featuredIn: "Ať žijí duchové!" }),
    sheet("c", "Š-Š-Šepotá", "Zuzana Norisová", { featuredIn: "Rebelové", originalSong: "Sugar Town" }),
    sheet("d", "Sugar Town", "Nancy Sinatra"),
    sheet("e", "Duch doby", "Někdo"),
    sheet("f", "We Are One", "Cam Clarke", { featuredIn: "The Lion King II" }),
    sheet("g", "Can You Feel the Love Tonight", "Elton John", { featuredIn: "The Lion King" }),
  ];
  const film = ["Hajný je lesa pán", "Pramen zdraví"];
  expect((await displayed(catalog, "Ať žijí duchové!")).titles).toEqual(film);
  expect((await displayed(catalog, "at ziji duchove")).titles).toEqual(film);
  expect((await displayed(catalog, "duchov")).titles).toEqual(expect.arrayContaining(film));
  expect((await displayed(catalog, "The Lion King")).titles).toEqual(["Can You Feel the Love Tonight", "We Are One"]);
  // The original comes first.
  expect((await displayed(catalog, "Sugar Town")).titles).toEqual(["Sugar Town", "Š-Š-Šepotá"]);
});

it("lists our own songs before imported ones that match equally well", async () => {
  const imported: Partial<SongDataApi> = {
    externalSource: { sourceId: "cifraclub", originalContent: "", url: "https://example.com" },
  };
  const catalog = [
    sheet("a", "Sametová", "Žlutý pes", imported),
    sheet("b", "Náhodou vlastní píseň s dlouhým názvem", "Žlutý pes; Někdo"),
    sheet("c", "Hallelujah", "Jeff Buckley", imported),
    sheet("d", "Hallelujah", "Leonard Cohen"),
    sheet("e", "Hallelujah I Love Her So", "Ray Charles"),
    sheet("f", "Akvarel", "Někdo", { ...imported, tags: "fairy-tale" }),
    sheet("g", "Zvonky", "Někdo", { tags: "fairy-tale" }),
  ];
  expect((await displayed(catalog, "Žlutý pes")).titles).toEqual(["Náhodou vlastní píseň s dlouhým názvem", "Sametová"]);
  // An imported song with exactly this title is still a better match than a longer title.
  expect((await displayed(catalog, "hallelujah")).songs.map((song) => song.id)).toEqual(["d", "c", "e"]);
  expect((await displayed(catalog, "pohádka")).titles).toEqual(["Zvonky", "Akvarel"]);
});

it("counts the songs that would be listed without the filters", async () => {
  const catalog = [
    sheet("a", "Wonderwall", "Žlutý pes", { language: "english" }),
    sheet("b", "Sametová", "Žlutý pes", { language: "czech" }),
    sheet("c", "Halo", "Oasis", { language: "english" }),
  ];
  try {
    expect((await displayed(catalog, "Žlutý pes")).hiddenCount).toBeUndefined();
    expect((await displayed(catalog, "")).hiddenCount).toBeUndefined();
    state.language = "czech";
    expect(await displayed(catalog, "Žlutý pes")).toMatchObject({ titles: ["Sametová"], hiddenCount: 1 });
    // The search forgives typos, so the count must too.
    expect(await displayed(catalog, "Žlutý pess")).toMatchObject({ titles: ["Sametová"], hiddenCount: 1 });
    expect((await displayed(catalog, "Sametová")).hiddenCount).toBe(0);
    expect((await displayed(catalog, "")).hiddenCount).toBe(2);
  } finally {
    state.language = "all";
  }
});

it("searches only the filtered songs, and says when the filters hide a better match", async () => {
  const catalog = [
    sheet("a", "Wonderwall", "Oasis", { language: "english" }),
    sheet("b", "Wonderful world", "Louis Armstrong", { language: "english" }),
    sheet("c", "Wonderboy", "Někdo", { language: "czech" }),
  ];
  try {
    const all = await displayed(catalog, "wonderwall");
    expect(all.titles[0]).toBe("Wonderwall");
    expect(all.betterMatchHidden).toBe(false);

    state.language = "czech";
    const vague = await displayed(catalog, "wonderwall");
    expect(vague.titles).toEqual(["Wonderboy"]);
    expect(vague.betterMatchHidden).toBe(true);
    // The song is there, so it doesn't have to be looked for on the internet.
    expect(vague.bestLocalScore).toBe(all.bestLocalScore);

    const nothing = await displayed(catalog, "armstrong");
    expect(nothing.titles).toEqual([]);
    expect(nothing.betterMatchHidden).toBe(true);

    expect((await displayed(catalog, "wonderboy")).betterMatchHidden).toBe(false);
    expect((await displayed(catalog, "qqqqqqq")).betterMatchHidden).toBe(false);
  } finally {
    state.language = "all";
  }
});
