import { z } from "zod/mini";
import { Note } from "src/lib/musicTypes";
import type { SongData } from "src/lib/songData";
import type { int, SongLanguage } from "src/lib/song-types";

export {
  isValidSongLanguage,
  type ChordPro,
  type EditorState,
  type int,
  type SongLanguage,
} from "src/lib/song-types";

type SortOrder = "descending" | "ascending";
type SortField = "title" | "artist" | "dateAdded" | "range";
interface SortSettings {
  order: SortOrder;
  field: SortField;
}

export interface Songbook {
  user: string;
  image: string;
  name: string;
  /** Owner's unique nickname, when set. Used as the shareable URL slug. */
  nickname?: string | null;
  songIds: Set<string>;
}

type LanguageCount = Record<SongLanguage, number>;
interface SongDB {
  songs: SongData[];
  songbooks: Songbook[]; // tracks all songbooks defined in the DB
  maxRange?: int;
  languages: LanguageCount; // counts the occurences of each language
}

export { Note };
export type { LanguageCount, SongDB, SortField, SortOrder, SortSettings };

export const redirectSearchSchema = z.object({
  redirect: z.catch(
    z.optional(z.string().check(z.refine((val) => val.startsWith("/") && !val.startsWith("//")))),
    undefined,
  ),
});
