import { normalizeWhitespace, replaceRepetitions } from "./chordpro";
import { moveChordsToSyllables } from "./chordSyllables";

/** Type and label. */
export const SECTION_START = /^\{start_of_(verse|chorus|bridge|interlude)(?:\s+[^:}]*)?(?::\s*([^}]*?))?\s*\}$/;
export const SECTION_RECALL = /^\{(verse|chorus|bridge|interlude)(?::\s*([^}]*?))?\s*\}$/;

const NUMBERED_VERSE = /\{start_of_verse:\s*[1-9]\d*\.*\s*\}/g;

/**
 * The numbers of verses are only noise, unless a recall refers to them. Then
 * all of them stay, so that the readers can count.
 */
export function removeUnusedVerseNumbers(chordpro: string): string {
  const recallsNumber = /\{verse:\s*\d/.test(chordpro);
  // Here {verse} means the last unnumbered verse; it would become another one.
  const recallsUnnumbered = /\{verse\}/.test(chordpro) && /\{start_of_verse\}/.test(chordpro);
  if (recallsNumber || recallsUnnumbered) return chordpro;
  return chordpro.replace(NUMBERED_VERSE, "{start_of_verse}");
}

/** Labels that only say the type of the section again, unlike "Intro" or "Rec.". */
const PLAIN_LABELS = {
  verse: /^(?:V|S|Verse|Sloka)\.?\s*\d*\.?$/i,
  chorus: /^(?:(?:R|C|Ref|Refr[eé]n|Chorus)\.?\s*\d*|\d+)\.?$/i,
  bridge: /^(?:(?:B|Bridge)\.?\s*\d*|\d+)\.?$/i,
  interlude: /^(?:(?:I|Interlude)\.?\s*\d*|\d+)\.?$/i,
};

/** For every recall of this type the line where the section it repeats starts. */
function findRecalled(lines: string[], type: string): (number | undefined)[] {
  const starts = new Map<string, number>();
  let last: number | undefined;
  return lines.flatMap((line, index) => {
    const start = SECTION_START.exec(line.trim());
    if (start?.[1] === type) starts.set(start[2] ?? "", last = index);
    const recall = SECTION_RECALL.exec(line.trim());
    return recall?.[1] === type ? [starts.get(recall[2] ?? "") ?? last] : [];
  });
}

/**
 * Labels are only needed to tell apart sections that come back. If the recalls
 * of a type repeat the same sections without its labels, all of them go.
 */
export function removeUnneededLabels(chordpro: string): string {
  let lines = removeUnusedVerseNumbers(chordpro).split("\n");
  for (const [type, plainLabel] of Object.entries(PLAIN_LABELS)) {
    const unlabelled = lines.map((line) => {
      const directive = SECTION_START.exec(line.trim()) ?? SECTION_RECALL.exec(line.trim());
      return directive?.[1] === type && directive[2] && plainLabel.test(directive[2])
        ? line.replace(/\s*:[^}]*\}/, "}")
        : line;
    });
    const before = findRecalled(lines, type);
    const after = findRecalled(unlabelled, type);
    if (before.every((start, index) => start === after[index])) lines = unlabelled;
  }
  return lines.join("\n");
}

/** "pes,přes" and "pes,[C]přes", but not in tabs and directives. */
export function addMissingSpaces(chordpro: string): string {
  let inTab = false;
  return chordpro.split("\n").map((line) => {
    if (/^\s*\{start_of_tab\b/.test(line)) inTab = true;
    if (/^\s*\{end_of_tab\b/.test(line)) inTab = false;
    return inTab || /^\s*\{/.test(line)
      ? line
      : line.replace(/(?<=\p{L}[,;!?])(?=(?:\[[^\]]*\])*\p{L})/gu, " ");
  }).join("\n");
}

/** The same characters as in the recalls that the song view understands. */
const RECALLABLE_LABEL = /^[\w\-+. \p{L}]+$/u;

/**
 * A verse, chorus or bridge written out again becomes a recall: {chorus}. Only
 * if the recall gives exactly the same words and chords: without a label, it
 * repeats the latest section of its type, so A B A stays as it is.
 */
export function recallRepeatedSections(chordpro: string): string {
  const source = chordpro.split("\n");
  const lines = source.map((line) => line.trim());
  /** What a recall would repeat, by type and label. */
  const latest = new Map<string, string>();
  const result: string[] = [];
  let inVariant = false;
  /** A variant changes the next recall, which must not become another one. */
  let variantWaits = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\{start_of_variant\b/.test(lines[i])) inVariant = variantWaits = true;
    if (lines[i] === "{end_of_variant}") inVariant = false;
    if (SECTION_RECALL.test(lines[i])) variantWaits = false;
    const [, type, label = ""] = (!inVariant && SECTION_START.exec(lines[i])) || [];
    if (!type || type === "interlude") {
      result.push(source[i]);
      continue;
    }

    const recall = label ? `{${type}: ${label}}` : `{${type}}`;
    const end = lines.findIndex((line, at) => at > i && (line === `{end_of_${type}}` || SECTION_START.test(line)));
    if (lines[end] !== `{end_of_${type}}`) { // not closed, so it is unclear what a recall would repeat
      latest.delete(recall);
      result.push(source[i]);
      continue;
    }

    const content = lines.slice(i + 1, end).join("\n").trim();
    const isRepeated = !!content && latest.get(recall) === content;
    if (isRepeated && !variantWaits && (!label || RECALLABLE_LABEL.test(label))) {
      result.push(recall);
    } else {
      latest.set(recall, content);
      result.push(...source.slice(i, end + 1));
    }
    i = end;
  }
  return result.join("\n");
}

type SheetFix = (chordpro: string, language?: string) => string;

/**
 * Everything that exact rules can fix, in the order it has to be done: labels
 * decide which sections are the same. The editor also offers them one by one.
 */
export const sheetFixes = {
  labels: removeUnneededLabels,
  repeats: replaceRepetitions,
  commas: addMissingSpaces,
  chords: moveChordsToSyllables,
  recalls: recallRepeatedSections,
} satisfies Record<string, SheetFix>;

/** Does all of them: for imports, and before the AI, so that it only gets what needs judgment. */
export function tidySheet(chordpro: string, language?: string): string {
  const fixes: SheetFix[] = Object.values(sheetFixes);
  return normalizeWhitespace(fixes.reduce((sheet, fix) => fix(sheet, language), chordpro));
}
