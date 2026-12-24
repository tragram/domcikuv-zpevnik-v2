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
