import type Fuse from "fuse.js";
import type { FuseOptionKey } from "fuse.js";
import { searchableName } from "src/lib/artists";
import { to_ascii } from "src/lib/song-ids";
import { parseTags } from "src/lib/song-tags";
import type { SongData } from "src/lib/songData";
import { findTag } from "~/lib/song-tag-labels";

/** The combined key finds a title typed together with the artist, in either order. */
export const songSearchKeys: FuseOptionKey<SongData>[] = [
  "title_for_search",
  "artist_for_search",
  {
    name: "both",
    getFn: ({ title_for_search: title, artist_for_search: artist }) => [`${title} ${artist}`, `${artist} ${title}`],
  },
];

/** Fuzzy scores up to this one (0 is perfect) mean that the right song was found. */
export const CLOSE_MATCH_SCORE = 0.05;

/** Shorter texts are a part of too many names. */
const MIN_NAME_PART_LENGTH = 3;

const names = (song: SongData) =>
  [song.featuredIn, song.originalSong].filter((name) => name !== undefined).map(searchableName);

/** Our own songs come before those imported from other websites. */
const ownFirst = (a: SongData, b: SongData) => Number(!!a.sourceAttribution) - Number(!!b.sourceAttribution);

const byTitle = (a: SongData, b: SongData) => ownFirst(a, b) || a.title.localeCompare(b.title);

/**
 * Puts our own songs first among those that match equally well: the same title, a part
 * of the title, or the artist. Fuzzy scores can't tell, since they also depend on the
 * length of the title. Each kind of match keeps its places in the list.
 */
function preferOwn(ranked: SongData[], name: string, artist: string) {
  const kindOf = (song: SongData) => {
    const title = searchableName(song.title);
    if (title === name) return "title";
    if (title.includes(name)) return "titlePart";
    return song.artist_for_search.includes(artist) ? "artist" : undefined;
  };
  const kinds = ranked.map(kindOf);
  const ordered = new Map([...new Set(kinds)].map((kind) => {
    const same = ranked.filter((_, index) => kinds[index] === kind);
    return [kind, (kind ? same.toSorted(ownFirst) : same).values()];
  }));
  return kinds.map((kind) => ordered.get(kind)!.next().value!);
}

/**
 * The best matches first, and the best score. Songs are also found by what they
 * have in common with others: a tag, the film they are from, or the original they
 * translate. Its whole name lists the original and all those songs, then those with a
 * longer name (a sequel) and only songs with the same words in their title or artist:
 * similar words would hide where the group ends. A part of the name adds the group to
 * an ordinary search.
 */
export function searchSongs(fuse: Fuse<SongData>, songs: SongData[], query: string) {
  const text = to_ascii(query).toLowerCase();
  const matches = fuse.search(text);
  const bestScore = matches[0]?.score ?? Infinity;

  const name = searchableName(query);
  const found = matches.map((match) => match.item);
  const ranked = name ? preferOwn(found, name, text.trim()) : found;
  const tag = findTag(query);
  const group = songs.filter((song) => (tag && parseTags(song.tags).includes(tag)) || names(song).includes(name));
  const related = name.length < MIN_NAME_PART_LENGTH ? []
    : songs.filter((song) => names(song).some((other) => other.includes(name))).toSorted(byTitle);
  const isLiteral = (song: SongData) =>
    searchableName(song.title).includes(name) || song.artist_for_search.includes(text.trim());
  if (name && group.length) {
    const original = songs.filter((song) => !group.includes(song) && searchableName(song.title) === name);
    const listed = new Set([...original, ...group.toSorted(byTitle), ...related, ...ranked.filter(isLiteral)]);
    return { songs: [...listed], bestScore: 0 };
  }
  if (!related.length) return { songs: ranked, bestScore };
  return { songs: [...new Set([...ranked.filter(isLiteral), ...related, ...ranked])], bestScore };
}
