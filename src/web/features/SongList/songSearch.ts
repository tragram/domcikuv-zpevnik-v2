import type { FuseOptionKey } from "fuse.js";
import type { SongData } from "src/lib/songData";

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
