import { to_ascii } from "./song-ids";
import { joinList, splitList } from "./text-list";

/** Not "&", which is also within names: Simon & Garfunkel. */
const DISPLAY_SEPARATOR = " · ";

/** For display; the stored text separates the names with semicolons. */
export const formatArtists = (artist: string): string => splitList(artist).join(DISPLAY_SEPARATOR);

/** About as much as fits in a row of the song list on a phone. */
const LONG_ARTISTS = 30;
/** Shorter last words say nothing by themselves: Xindl X. */
const MIN_SURNAME_LENGTH = 3;

/**
 * Several artists by their surnames, for where the full names don't fit:
 * Ježek · Voskovec · Werich. Undefined when the full names are short enough.
 * A band can't be told from a person, so its name may be shortened too.
 */
export function formatSurnames(artist: string): string | undefined {
  const names = splitList(artist);
  if (names.length < 2 || formatArtists(artist).length <= LONG_ARTISTS) return undefined;
  return names.map((name) => {
    const words = name.split(/\s+/);
    const surname = words[words.length - 1];
    return words.length <= 3 && surname.length >= MIN_SURNAME_LENGTH ? surname : name;
  }).join(DISPLAY_SEPARATOR);
}

/** Lower case without accents and extra spaces, for comparing names. */
export const normalizeName = (name: string): string =>
  to_ascii(name).toLowerCase().trim().replace(/\s+/g, " ");

/** Lower case words without accents and punctuation, for searching: "Ať žijí duchové!" has an exclamation mark. */
export const searchableName = (name: string): string =>
  normalizeName(name.replace(/['’]/g, "").replace(/[^\p{L}\p{N}\s]+/gu, " "));

/** The same for the same artists in any order. */
export const artistsKey = (artist: string): string =>
  joinList(splitList(artist).map(normalizeName).sort());

// "&", "a" and "and" are also common within the name of one act.
const CLEAR_SEPARATORS = /[/+,]|\s(?:feat|ft)\.?\s/i;
const ANY_SEPARATOR = /\s*[/+,&]\s*|\s+(?:feat\.?|ft\.?|a|and)\s+/i;
/** Keeps names like AC/DC whole. */
const MIN_NAME_LENGTH = 3;

/** The names in a text that looks like several artists, otherwise undefined. */
export function guessArtists(text: string, isKnownArtist: boolean): string[] | undefined {
  if (isKnownArtist && !CLEAR_SEPARATORS.test(text)) return undefined;
  const names = text.trim().split(ANY_SEPARATOR);
  return names.length > 1 && names.every((name) => name.length >= MIN_NAME_LENGTH) ? names : undefined;
}
