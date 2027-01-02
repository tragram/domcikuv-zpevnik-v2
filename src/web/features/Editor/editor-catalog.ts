import Fuse from "fuse.js";
import { artistsKey, normalizeName as normalize } from "src/lib/artists";
import { splitList } from "src/lib/text-list";
import { songBaseId } from "src/lib/song-ids";
import type { SongDataApi } from "src/lib/contracts/api-types";

type CatalogSong = Pick<SongDataApi, "id" | "artist" | "title" | "featuredIn" | "originalSong">;

// Fuse thresholds range from 0 (strict) to 1 (most permissive).
const suggestionThresholds = {
  name: 0.4,
  title: 0.4,
};
const minFuzzyQueryLength = 2;
const maxSuggestions = 5;

export type EditorCatalogIndex = ReturnType<typeof indexEditorCatalog>;

/** Suggests existing names, those that contain the text before similar ones. */
function indexNames(allNames: Iterable<string | undefined>) {
  /** The first spelling of each name, by normalized name. */
  const names = new Map<string, string>();
  for (const name of allNames) {
    if (name && !names.has(normalize(name))) names.set(normalize(name), name);
  }
  const sorted = [...names]
    .map(([key, name]) => ({ key, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const fuzzySearch = new Fuse(sorted, {
    keys: ["key"],
    ignoreLocation: true,
    threshold: suggestionThresholds.name,
  });

  return {
    has: (name: string) => names.has(normalize(name)),

    suggest(value: string) {
      const query = normalize(value);
      if (!query || names.has(query)) return [];

      const prefixes: string[] = [];
      const otherMatches: string[] = [];
      for (const { key, name } of sorted) {
        if (key.startsWith(query)) prefixes.push(name);
        else if (key.includes(query)) otherMatches.push(name);
      }
      const literalMatches = [...prefixes, ...otherMatches];
      if (query.length < minFuzzyQueryLength || literalMatches.length >= maxSuggestions) {
        return literalMatches.slice(0, maxSuggestions);
      }

      const fuzzyMatches = fuzzySearch.search(query)
        .filter(({ item }) => !item.key.includes(query))
        .map(({ item }) => item.name);
      return [...literalMatches, ...fuzzyMatches].slice(0, maxSuggestions);
    },
  };
}

export function indexEditorCatalog(songs: readonly CatalogSong[]) {
  const songsById = new Map(songs.map((song) => [song.id, song]));
  const songsByArtists = new Map<string, CatalogSong[]>();

  for (const song of songs) {
    const key = artistsKey(song.artist);
    if (!key) continue;
    const sameArtists = songsByArtists.get(key);
    if (sameArtists) sameArtists.push(song);
    else songsByArtists.set(key, [song]);
  }

  const artists = indexNames(songs.flatMap((song) => splitList(song.artist)));
  const films = indexNames(songs.map((song) => song.featuredIn));
  const originals = indexNames(songs.flatMap((song) => [song.originalSong, song.title]));
  const titleSearches = new Map<string, Fuse<CatalogSong>>();

  return {
    isKnownArtist: artists.has,
    suggestArtists: artists.suggest,
    suggestFeaturedIn: films.suggest,
    suggestOriginalSongs: originals.suggest,

    suggestTitles(artist: string, value: string, editingSongId?: string) {
      const artistKey = artistsKey(artist);
      const artistSongs = songsByArtists.get(artistKey);
      const titleKey = normalize(value);
      // A title with a trailing note like "(live)" can still match the base title.
      const query = titleKey.replace(/\s+\([^()]+\)$/, "");
      if (!artistSongs || query.length < minFuzzyQueryLength) return [];
      if (artistSongs.some((song) => normalize(song.title) === titleKey)) return [];

      let search = titleSearches.get(artistKey);
      if (!search) {
        search = new Fuse(artistSongs, {
          keys: [{ name: "title", getFn: (song) => normalize(song.title) }],
          ignoreLocation: true,
          threshold: suggestionThresholds.title,
        });
        titleSearches.set(artistKey, search);
      }

      const suggestions = new Map<string, string>();
      for (const { item } of search.search(query)) {
        if (item.id === editingSongId) continue;
        const key = normalize(item.title);
        if (!suggestions.has(key) || item.id === songBaseId(item.title, artist)) {
          suggestions.set(key, item.title);
        }
      }
      return [...suggestions.values()].slice(0, maxSuggestions);
    },

    findMatches(artist: string, title: string, editingSongId?: string) {
      const normalizedTitle = normalize(title);
      const artistKey = artistsKey(artist);
      if (!normalizedTitle || !artistKey) return { matches: [], versionTarget: undefined };

      const matches = (songsByArtists.get(artistKey) ?? []).filter(
        (song) => song.id !== editingSongId && normalize(song.title) === normalizedTitle,
      );
      // The create endpoint uses the derived ID, which can differ from a metadata match.
      const versionTarget = editingSongId === undefined
        ? songsById.get(songBaseId(title, artist))
        : undefined;
      if (versionTarget && !matches.includes(versionTarget)) matches.unshift(versionTarget);
      return { matches, versionTarget };
    },
  };
}
