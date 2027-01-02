import { joinList, splitList } from "./text-list";

/** Every tag a song can have. These ids are what gets stored; the UI names them. */
export const SONG_TAGS = ["theme-tune", "fairy-tale", "musical", "film", "folk", "translation"] as const;

export type SongTag = (typeof SONG_TAGS)[number];

/** Songs with one of these tags can name the film, show or game they are from. */
export const FEATURED_IN_TAGS: readonly SongTag[] = ["theme-tune", "fairy-tale", "musical", "film"];

/** The known tags in a stored text, always in the order of SONG_TAGS. */
export const parseTags = (text: string | null | undefined): SongTag[] => {
  const ids = splitList((text ?? "").toLowerCase());
  return SONG_TAGS.filter((tag) => ids.includes(tag));
};

export const unknownTags = (text: string): string[] =>
  splitList(text).filter((id) => !SONG_TAGS.includes(id.toLowerCase() as SongTag));

/** One spelling for the same tags, so that their order is never a change. */
export const normalizeTags = (text: string | null | undefined): string | null =>
  joinList(parseTags(text)) || null;
