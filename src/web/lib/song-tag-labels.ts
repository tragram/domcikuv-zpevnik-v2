import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { normalizeName } from "src/lib/artists";
import { SONG_TAGS, type SongTag } from "src/lib/song-tags";
import { translations } from "./i18n";

// Short, so that three of them fit on one line in the editor.
export const songTagLabels: Record<SongTag, MessageDescriptor> = {
  "theme-tune": msg`theme`,
  "fairy-tale": msg`fairy tale`,
  musical: msg`musical`,
  film: msg`film`,
  folk: msg`folk`,
  translation: msg`translation`,
};

// In every language, so that a shared link works for everyone.
const searchNames = SONG_TAGS.map((tag) => [tag, translations(songTagLabels[tag]).map(normalizeName)] as const);

/** Another ending is fine too, e.g. "pohádky" or "musicals". */
const isNameOf = (text: string, name: string) =>
  text === name || (text.length <= name.length + 1 && text.length >= name.length && text.startsWith(name.slice(0, -1)));

/** The tag whose name was typed in the search, with or without accents. */
export function findTag(query: string): SongTag | undefined {
  const text = normalizeName(query);
  return searchNames.find(([, names]) => names.some((name) => isNameOf(text, name)))?.[0];
}
