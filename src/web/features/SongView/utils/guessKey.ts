// Kept apart from songRendering so callers like the song list don't pull in the renderer.
import { Key } from "src/lib/musicTypes";
import { czechToEnglish } from "./preparseChordpro";

/**
 * Extracts root + quality from a raw chord string, e.g. "Cmaj7" → "C",
 * "F#m7" → "F#m", "Bbm" → "Bbm". Only the letter is uppercased so that
 * flat accidentals (lowercase 'b') are preserved — "Bb" must not become "BB".
 */
function extractBaseKey(rawChord: string): string | null {
  const match = rawChord.match(/^([A-G])([#b]?)(m(?:in)?(?![a-z]))?/i);
  if (!match) return null;
  const root = match[1].toUpperCase() + match[2];
  const isMinor = match[3] ? "m" : "";
  return root + isMinor;
}

/**
 * Returns the key of a song from its ChordPro content.
 * Checks the explicit {key:} directive first; otherwise uses the first chord.
 * Keys derived from flat-notation chords (e.g. Db) are stored internally by
 * semitone value and serialised back via sharp notation (C#), so the renderer
 * always prefers sharps unless the song explicitly declares a flat key.
 */
export function guessKey(chordProContent: string): Key | undefined {
  // 1. Explicit {key:} directive wins immediately
  const keyMetaMatch = chordProContent.match(/\{key:\s*([^}]+)\}/i);
  if (keyMetaMatch) {
    const parsedKey = Key.parse(keyMetaMatch[1].trim(), false);
    if (parsedKey) return parsedKey;
  }

  // 2. Convert Czech notation (H→B, B→Bb) before extracting chords
  const englishContent = czechToEnglish(chordProContent);

  // 3. First chord is used as the key
  const chordRegex = /\[([A-G][A-Za-z\d#b,\s/]{0,15})\]/i;
  const match = chordRegex.exec(englishContent);
  if (match) {
    const baseKey = extractBaseKey(match[1]);
    if (baseKey) return Key.parse(baseKey, false);
  }

  return undefined;
}
