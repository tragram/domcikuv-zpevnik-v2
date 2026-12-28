// Primitive song types shared by the web app, the SongData model and scripts.
import type { EditorSubmitSchemaInput } from "src/lib/contracts/editor-schema";

export type int = number; // dumb TS doesn't have int...

export type ChordPro = string;

export type EditorState = EditorSubmitSchemaInput & {
  /** For new songs: true if the editor guessed the language, false if a person set it. */
  languageGuessed?: boolean;
};

export const SONG_LANGUAGES = [
  "all",
  "czech",
  "english",
  "german",
  "icelandic",
  "slovak",
  "polish",
  "spanish",
  "romanian",
  "finnish",
  "estonian",
  "french",
  "italian",
  "portuguese",
  "other",
] as const;

export type SongLanguage = (typeof SONG_LANGUAGES)[number];

const validLanguages = new Set(SONG_LANGUAGES);

export const isValidSongLanguage = (lang?: string): lang is SongLanguage => {
  return lang === undefined || validLanguages.has(lang as SongLanguage);
};
