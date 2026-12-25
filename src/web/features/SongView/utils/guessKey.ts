// Kept apart from songRendering so callers like the song list don't pull in the renderer.
import { findChords, isMinorChord, pitchClass } from "src/lib/chords";
import { Key, KeyMode, Note } from "src/lib/musicTypes";

/**
 * Returns the key of a song from its ChordPro content: the {key:} directive if
 * there is one, otherwise the first chord.
 */
export function guessKey(chordProContent: string): Key | undefined {
  const directive = chordProContent.match(/\{key:\s*([^}]+)\}/i);
  const key = directive && Key.parse(directive[1]);
  if (key) return key;

  const [first] = findChords(chordProContent);
  return first && new Key(
    Note.fromValue(pitchClass(first.root)),
    isMinorChord(first) ? KeyMode.Minor : KeyMode.Major,
    first.root,
  );
}
