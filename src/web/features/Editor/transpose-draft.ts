import { transposeChords } from "src/lib/chords";
import { Key, Note, transposeMelody, transposeRange } from "src/lib/musicTypes";
import type { EditorState } from "~/types/types";
import { guessKey } from "../SongView/utils/guessKey";
import { parseMetadataFromChordPro } from "./editor-state";

function transposeCapo(capo: number, steps: number) {
  const fret = (capo - steps) % 12;
  return fret < 0 ? fret + 12 : fret;
}

export function transposeDraft(draft: EditorState, steps: -1 | 1): EditorState {
  const directives = parseMetadataFromChordPro(draft.chordpro);
  const draftKey = Key.parse(draft.key ?? null);
  // The key decides between sharps and flats.
  const songKey = Key.parse(directives.key ?? null) ?? draftKey ??
    guessKey(draft.chordpro) ?? new Key(new Note("C"));

  const chordpro = transposeChords(draft.chordpro, songKey, songKey.transposed(steps))
    .replace(/\{key:\s*([^}]+)\}/i, (match, value: string) => {
      const key = Key.parse(value);
      return key ? "{key: " + key.transposed(steps) + "}" : match;
    })
    .replace(/\{capo:\s*([^}]+)\}/i, (match, value: string) => {
      const capo = parseInt(value.trim(), 10);
      return Number.isNaN(capo) ? match : "{capo: " + transposeCapo(capo, steps) + "}";
    })
    .replace(/\{range:\s*([^}]+)\}/i, (match, value: string) => {
      const range = transposeRange(value, steps);
      return range === undefined ? match : "{range: " + range + "}";
    })
    .replace(/\{startmelody:\s*([^}]+)\}/i, (_, value: string) => "{startmelody: " + transposeMelody(value, steps) + "}");

  const next = { ...draft, ...parseMetadataFromChordPro(chordpro), chordpro };
  if (draftKey && directives.key === undefined) {
    next.key = draftKey.transposed(steps).toString();
  }
  if (draft.capo != null && draft.capo !== "" && directives.capo === undefined) {
    next.capo = transposeCapo(Number(draft.capo), steps);
  }
  if (draft.range && directives.range === undefined) {
    next.range = transposeRange(draft.range, steps) ?? draft.range;
  }
  if (draft.startMelody && directives.startMelody === undefined) {
    next.startMelody = transposeMelody(draft.startMelody, steps);
  }
  return next;
}
