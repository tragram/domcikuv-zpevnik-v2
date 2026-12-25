/**
 * Key helpers for the backfill scripts. The transposing itself is the editor's
 * (src/lib), so the results match.
 *
 * Stored chordpro has no {key}/{capo} preamble (those are DB columns), so only
 * the inline [chords] are in the text; the key, range and start melody columns
 * are transposed separately.
 */
import { Key } from "../../src/lib/musicTypes";
import { guessKey } from "../../src/web/features/SongView/utils/guessKey";

/** Signed, minimal semitone delta from `fromKey` to `toKey` (Czech notation). */
export function keyStepsBetween(fromKey: string, toKey: string): number | null {
  const a = Key.parse(fromKey, true);
  const b = Key.parse(toKey, true);
  if (!a || !b) return null;
  let d = (b.note.getSemitoneValue() - a.note.getSemitoneValue()) % 12;
  if (d < 0) d += 12;
  if (d > 6) d -= 12; // take the shorter direction (e.g. +7 -> -5)
  return d;
}

/** Best-effort source key from the first inline chord, when no key is stored. */
export const guessKeyFromChords = (content: string): string | null =>
  guessKey(content)?.toString() ?? null;
