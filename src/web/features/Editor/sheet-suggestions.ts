import { findBareStrumming, wrapBareStrumming } from "src/lib/bareStrumming";
import { replaceRepetitions } from "src/lib/chordpro";
import { parseChord } from "src/lib/chords";
import { isConvertibleFormat } from "src/lib/chords2chordpro";
import { moveChordsToSyllables } from "src/lib/chordSyllables";
import { findLongLines } from "src/lib/longLines";
import { parseStrumLine } from "src/lib/strumPattern";
import { addMissingSpaces, removeUnneededLabels } from "./sheet-review";

const SECTION = /^\{start_of_(verse|chorus|bridge)\b[^}]*\}$/;
/** From here on, a section is easier to read in two halves. */
const LONG_SECTION = 8;
const STRUMMING = /\{start_of_strumming[^}]*\}[\s\S]*?\{end_of_strumming\}\n*/g;

export type SuggestionId =
  | "chords" | "repeats" | "labels" | "unknownChords" | "commas" | "longLines" | "halves" | "recalls" | "interludes" | "strumming";

export interface SheetSuggestion {
  id: SuggestionId;
  /** The lines it is about, counted from zero. */
  lines: number[];
  /** Only if it is clear what to do: the whole sheet with this one thing fixed. */
  fix?: (chordpro: string) => string;
}

const fixes = (language?: string) => ({
  chords: (chordpro: string) => moveChordsToSyllables(chordpro, language),
  repeats: replaceRepetitions,
  labels: removeUnneededLabels,
  commas: addMissingSpaces,
}) satisfies Partial<Record<SuggestionId, (chordpro: string) => string>>;

function changedLines(before: string[], fixed: string): number[] {
  const after = fixed.split("\n");
  const changed = before.flatMap((line, index) => (line === after[index] ? [] : [index]));
  // If lines were joined, all the ones below only moved.
  return before.length === after.length ? changed : changed.slice(0, 1);
}

/** "N.C." means no chord, "[*pause]" is a note above the words. */
const isKnown = (chord: string) => /^(?:N\.?C\.?$|\*)/.test(chord) || !!parseChord(chord);

function findSectionLines(lines: string[]) {
  const halves: number[] = [];
  const recalls: number[] = [];
  const known = new Set<string>();
  let start = -1;
  let inVariantOrTab = false;
  lines.forEach((line, index) => {
    if (/^\{start_of_(?:variant|tab)\b/.test(line)) inVariantOrTab = true;
    if (/^\{end_of_(?:variant|tab)\}/.test(line)) inVariantOrTab = false;
    if (inVariantOrTab) return;
    if (SECTION.test(line)) start = index;
    if (start < 0 || !/^\{end_of_(?:verse|chorus|bridge)\}$/.test(line)) return;
    const content = lines.slice(start + 1, index).join("\n").trim();
    const sung = content.replace(STRUMMING, "").trim();
    if (sung && !sung.includes("\n\n") && sung.split("\n").length >= LONG_SECTION) halves.push(start);
    const section = `${SECTION.exec(lines[start])?.[1]}\n${content}`;
    if (content && known.has(section)) recalls.push(start);
    known.add(section);
    start = -1;
  });
  return { halves, recalls };
}

/** Lines with lyrics in interludes, where usually nothing is sung. */
function findInterludeLyrics(lines: string[]): number[] {
  let inInterlude = false;
  let inBlock = false;
  return lines.flatMap((line, index) => {
    const [, edge, type] = /^\{(start|end)_of_(\w+)/.exec(line) ?? [];
    if (type === "interlude") inInterlude = edge === "start";
    else if (type) inBlock = edge === "start";
    // neither chords, repeat signs nor bare strumming, which has its own suggestion
    const isText = /\p{L}/u.test(line) && parseStrumLine(line).kind === "invalid";
    return inInterlude && !inBlock && isText ? [index] : [];
  });
}

/** What could be better in the sheet, found by rules without AI. */
export function findSuggestions(chordpro: string, language?: string): SheetSuggestion[] {
  // Text that is yet to be converted would only give nonsense.
  if (!/\{start_of_/.test(chordpro) || isConvertibleFormat(chordpro)) return [];
  const source = chordpro.split("\n");
  const lines = source.map((line) => line.trim());

  const unknownChords: number[] = [];
  let inTab = false;
  lines.forEach((line, index) => {
    if (/^\{start_of_tab\b/.test(line)) inTab = true;
    if (/^\{end_of_tab\}/.test(line)) inTab = false;
    if (inTab || line.startsWith("{")) return;
    const chords = Array.from(line.matchAll(/\[([^\]]*)\]/g), (match) => match[1]);
    if (chords.some((chord) => !isKnown(chord))) unknownChords.push(index);
  });

  const { halves, recalls } = findSectionLines(lines);
  const fixable = (Object.entries(fixes(language)) as [SuggestionId, (text: string) => string][])
    .map(([id, fix]): SheetSuggestion => ({ id, lines: changedLines(source, fix(chordpro)), fix }));
  return [
    { id: "unknownChords" as const, lines: unknownChords },
    ...fixable,
    { id: "strumming" as const, lines: findBareStrumming(chordpro), fix: wrapBareStrumming },
    { id: "recalls" as const, lines: recalls },
    { id: "interludes" as const, lines: findInterludeLyrics(lines) },
    { id: "longLines" as const, lines: findLongLines(chordpro).map(({ index }) => index) },
    { id: "halves" as const, lines: halves },
  ].filter((suggestion) => suggestion.lines.length > 0);
}
