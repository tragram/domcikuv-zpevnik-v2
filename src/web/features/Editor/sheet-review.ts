import { normalizeWhitespace, replaceRepetitions } from "src/lib/chordpro";
import { parseChord } from "src/lib/chords";
import { moveChordsToSyllables } from "src/lib/chordSyllables";
import { formatChordpro } from "src/lib/formatChordpro";
import { preparseDirectives } from "../SongView/utils/preparseChordpro";
import { applyVariant, isEffectiveVariant } from "../SongView/utils/variantHandlers";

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
    const start = START.exec(line.trim());
    if (start?.[1] === type) starts.set(start[2] ?? "", last = index);
    const recall = RECALL.exec(line.trim());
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
      const directive = START.exec(line.trim()) ?? RECALL.exec(line.trim());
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

/** Everything with exact rules, so that the AI only gets what needs judgment. */
export const tidySheet = (chordpro: string, language?: string) =>
  normalizeWhitespace(moveChordsToSyllables(addMissingSpaces(replaceRepetitions(removeUnneededLabels(chordpro))), language));

export interface SheetReviewChecks {
  /** Original lines with words that are no longer sung in their place. */
  missingText: string[];
  /** Lines of the result with words that are not in the original. */
  newText: string[];
  /** Lines sung more times than before, often rightly: "Ref." became a recall. */
  repeatedText: string[];
  /** Original lines whose chords were moved, changed or removed. */
  changedChords: string[];
  /** Bracketed text that isn't a chord, only if it's new. */
  unreadableChords: string[];
  /** Warnings that the song would show, only the new ones. */
  warnings: string[];
}

const START = /^\{start_of_(verse|chorus|bridge|interlude)(?:\s+[^:}]*)?(?::\s*([^}]*?))?\s*\}$/;
const RECALL = /^\{(verse|chorus|bridge|interlude)(?::\s*([^}]*?))?\s*\}$/;
const VARIANT = /^\{start_of_variant:\s*([\w-]+)(?::\s*(\d+))?\s*\}$/;
const TAB = /\{start_of_tab[^}]*\}[\s\S]*?\{end_of_tab\}/g;
const REPEAT = /𝄆([^𝄆𝄇]*)𝄇(?:\s*\(?(\d+)\s*[x×]\)?)?/gu;
const MAX_REPEATS = 20;

/** The lines as they are played: recalls, variants and repeats written out. */
function writeOut(chordpro: string): string[] {
  const sections = new Map<string, string[]>();
  const played: string[] = [];
  let section: { type: string; label: string; lines: string[] } | undefined;
  let variant: { type: string; args: string[]; lines: string[]; open: boolean } | undefined;

  for (const line of chordpro.replace(TAB, "").split("\n").map((text) => text.trim())) {
    const start = START.exec(line);
    const recall = RECALL.exec(line);
    const variantStart = VARIANT.exec(line);
    if (variantStart) {
      variant = { type: variantStart[1], args: variantStart[2] ? [variantStart[2]] : [], lines: [], open: true };
    } else if (line === "{end_of_variant}") {
      if (variant) variant.open = false;
    } else if (variant?.open) {
      variant.lines.push(line);
    } else if (start) {
      section = { type: start[1], label: start[2] ?? "", lines: [line] };
    } else if (section && line === `{end_of_${section.type}}`) {
      const lines = [...section.lines, line];
      sections.set(`${section.type}:${section.label}`, lines);
      sections.set(section.type, lines); // the last one, used if the label is unknown
      played.push(...lines);
      section = undefined;
    } else if (recall && !section) {
      const lines = sections.get(`${recall[1]}:${recall[2] ?? ""}`) ?? sections.get(recall[1]) ?? [];
      played.push(...(variant && isEffectiveVariant(variant.type, variant.lines) ? applyVariant(lines, variant.type, variant.lines, true, "", variant.args) : lines));
      variant = undefined;
    } else if (section) {
      section.lines.push(line);
    } else {
      played.push(line);
    }
  }
  if (section) played.push(...section.lines);
  if (variant) played.push(...variant.lines);

  return played
    .join("\n")
    .replace(/\{(?:comment|c):\s*([^}%]*)\}/g, "$1")
    .replace(/\{[^}]*\}/g, "")
    .replace(REPEAT, (_, inner: string, count?: string) =>
      Array(Math.min(Number(count ?? 2), MAX_REPEATS)).fill(inner).join("\n"))
    .split("\n");
}

interface Word {
  text: string;
  /** Chords played on the word or before it, with their position in it. */
  chords: string[];
  line: string;
}

/** "R:", "2.", "*:" at the start of a line; the section says the same. */
const LEFTOVER_LABEL = /^\s*(?:(?:R|Ref|Refrén|S)\d*\s*[.:]+|\d+\.|\*:)\s*/i;

function readWords(chordpro: string): Word[] {
  const words: Word[] = [];
  let pending: string[] = [];
  for (const line of writeOut(chordpro)) {
    // A word can have chords inside it: "kate[E]drál"
    for (const [source] of line.replace(LEFTOVER_LABEL, "").matchAll(/(?:\[[^\]]*\]|[\p{L}\p{N}])+/gu)) {
      let text = "";
      let chords = pending;
      pending = [];
      for (const [token, bracket] of source.matchAll(/\[([^\]]*)\]|[\p{L}\p{N}]+/gu)) {
        if (bracket === undefined) text += token.toLowerCase();
        else chords.push(...bracket.split(/\s+/).filter(Boolean).map((name) => `${text.length}:${name}`));
      }
      // A chord after the last letter is played before the next word.
      const after = `${text.length}:`;
      pending = chords.filter((chord) => chord.startsWith(after)).map((chord) => `0:${chord.slice(after.length)}`);
      chords = chords.filter((chord) => !chord.startsWith(after));
      if (text) words.push({ text, chords, line: line.trim() });
    }
  }
  return [...words, { text: "", chords: pending, line: words.at(-1)?.line ?? "" }];
}

/** For every word of the original its counterpart in the result (longest common subsequence). */
function alignWords(original: Word[], result: Word[]): (Word | undefined)[] {
  const width = result.length + 1;
  const lengths = new Uint16Array((original.length + 1) * width);
  for (let i = original.length - 1; i >= 0; i--) {
    for (let j = result.length - 1; j >= 0; j--) {
      lengths[i * width + j] = original[i].text === result[j].text
        ? lengths[(i + 1) * width + j + 1] + 1
        : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
    }
  }
  const matches: (Word | undefined)[] = [];
  for (let i = 0, j = 0; i < original.length; i++) {
    while (j < result.length && original[i].text !== result[j].text &&
      lengths[i * width + j + 1] >= lengths[(i + 1) * width + j]) j++;
    matches.push(j < result.length && original[i].text === result[j].text ? result[j++] : undefined);
  }
  return matches;
}

/** Without the spaces around lines, which saving removes too. */
const tabs = (chordpro: string) =>
  (chordpro.match(TAB) ?? []).map((tab) => tab.split("\n").map((line) => line.trim()).filter(Boolean).join("\n"));

const unreadableChords = (chordpro: string) =>
  Array.from(chordpro.matchAll(/\[([^\]\n]*)\]/g), (match) => match[1])
    .filter((text) => text.split(/\s+/).some((part) => part && !parseChord(part)));

export const renderWarnings = (chordpro: string) =>
  Array.from(
    preparseDirectives(formatChordpro(chordpro)).matchAll(/\{comment: ((?:Warning|Error|Invalid)[^}]*)\}/g),
    (match) => match[1],
  );

const unique = (items: string[]) => [...new Set(items)];
const onlyNew = (before: string[], after: string[]) =>
  unique(after).filter((item) => !before.includes(item));

/** Finds what the AI should not have changed. It can't be trusted to say so. */
export function checkSheetReview(original: string, result: string, language?: string): SheetReviewChecks {
  const before = readWords(moveChordsToSyllables(original, language)); // done on purpose, not by the AI
  const after = readWords(result);
  const known = new Set(before.map(({ text }) => text));
  const matches = alignWords(before, after);
  const matched = new Set(matches);
  const missingText = unique([
    ...before.filter((_, index) => !matches[index]).map(({ line }) => line),
    ...onlyNew(tabs(result), tabs(original)),
  ]);
  const newText = unique(after.filter(({ text }) => !known.has(text)).map(({ line }) => line));
  return {
    missingText,
    newText,
    repeatedText: onlyNew(newText, after.filter((word) => !matched.has(word)).map(({ line }) => line)),
    changedChords: unique(before
      .filter(({ chords }, index) => chords.some((chord) => matches[index] && !matches[index].chords.includes(chord)))
      .map(({ line }) => line)).filter((line) => !missingText.includes(line)),
    unreadableChords: onlyNew(unreadableChords(original), unreadableChords(result)),
    warnings: onlyNew(renderWarnings(original), renderWarnings(result)),
  };
}
