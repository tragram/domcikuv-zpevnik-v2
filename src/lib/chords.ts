/**
 * Reading, writing, transposing and spelling chord names: the only place that
 * knows that the Czech H is the English B and the Czech B the English Bb.
 *
 * Notes are positions on the circle of fifths (… Eb -3, Bb -2, F -1, C 0, G 1,
 * D 2 …, F# 6, C# 7 …), so that D# (9) and Eb (-3) stay different notes.
 * Transposing adds the distance between the two keys, which keeps the author's
 * spelling: the Bb of a song in C becomes the C of a song in D, never B#.
 */
import type { Key } from "./musicTypes";

export type Notation = "czech" | "english";

const LETTERS = "FCGDAEB";
// "Es" and "As", but not the start of "Esus" and "Asus"
const NOTE = "[AE]s(?!us)|[A-H](?:is|es|[#b♯♭])?";
const NOTE_PATTERN = new RegExp(`^(?:${NOTE})$`);

/** Position of a note on the circle of fifths, or undefined if it isn't one. */
export function parseNote(
  name: string,
  notation: Notation = "czech",
): number | undefined {
  if (!NOTE_PATTERN.test(name)) return undefined;
  const letter = name[0];
  const accidental = name.slice(1);
  const sharp = /^(?:#|♯|is)$/.test(accidental);
  const flat = accidental !== "" && !sharp;
  if (letter === "H") {
    if (notation === "english") return undefined;
    return sharp ? 12 : flat ? -2 : 5;
  }
  // The Czech B is already flat; "Bb" can only be the English name for it.
  if (letter === "B" && notation === "czech") return sharp ? 5 : -2;
  return LETTERS.indexOf(letter) - 1 + (sharp ? 7 : flat ? -7 : 0);
}

export function writeNote(fifths: number, notation: Notation = "czech"): string {
  if (notation === "czech") {
    if (fifths === -2) return "B";
    if (fifths === 5) return "H";
  }
  const position = fifths + 1;
  const accidentals = Math.floor(position / 7);
  return (
    LETTERS[position - 7 * accidentals] +
    (accidentals < 0 ? "b" : "#").repeat(Math.abs(accidentals))
  );
}

/** Semitones above C, 0–11. */
export const pitchClass = (fifths: number) => (((fifths * 7) % 12) + 12) % 12;

/** The same tone with a spelling between `min` and `max` (at least 12 apart, inclusive). */
export function spellWithin(fifths: number, min: number, max: number): number {
  while (fifths > max) fifths -= 12;
  while (fifths < min) fifths += 12;
  return fifths;
}

/** Gb to A#: everything with at most one accidental, without E#, B#, Cb and Fb. */
const usualName = (fifths: number) => spellWithin(fifths, -6, 10);

export interface ChordName {
  /** An opening parenthesis of an optional chord. */
  prefix: string;
  root: number;
  /** Quality and extensions, as typed. */
  suffix: string;
  bass?: number;
  /** What follows the bass note, e.g. a closing parenthesis. */
  tail: string;
}

const SUFFIX =
  "(?:major|minor|maj|min|ma|mi|m|M|dim|aug|sus|add|dom|alt|unis|(?:no|omit)(?=\\d)|[\\d#b♯♭+\\-()°ºøØΔ,.*\\s/])*";
const CHORD_PATTERN = new RegExp(
  `^(\\(?)(${NOTE})(${SUFFIX})(?:/(${NOTE})([)*,.\\s]*))?$`,
);
const MAX_CHORD_LENGTH = 30;

/** Undefined for anything that isn't a chord, such as "Bridge" or "N.C.". */
export function parseChord(
  text: string,
  notation: Notation = "czech",
): ChordName | undefined {
  if (text.length > MAX_CHORD_LENGTH) return undefined;
  const match = CHORD_PATTERN.exec(text.trim());
  if (!match) return undefined;
  const [, prefix, rootName, suffix, bassName, tail = ""] = match;
  const root = parseNote(rootName, notation);
  const bass = bassName ? parseNote(bassName, notation) : undefined;
  if (root === undefined || (bassName && bass === undefined)) return undefined;
  return { prefix, root, suffix, bass, tail };
}

export function writeChord(chord: ChordName, notation: Notation = "czech"): string {
  const bass = chord.bass === undefined ? "" : `/${writeNote(chord.bass, notation)}`;
  return chord.prefix + writeNote(chord.root, notation) + chord.suffix + bass + chord.tail;
}

export const isMinorChord = ({ suffix }: ChordName) => /^(?:m(?!a)|-)/.test(suffix);
const isDiminished = ({ suffix }: ChordName) => /dim|°|º/.test(suffix);

/**
 * Moves a chord from one key to another (or, with the same key twice, only
 * fixes a spelling that makes no sense in it, like D# in F major).
 */
export function transposeChord(chord: ChordName, from: Key, to: Key): ChordName {
  const steps = to.tonic - from.tonic;
  // Diminished chords lead up to the next one, so theirs are often sharps.
  const sharpest = to.signature + (isDiminished(chord) ? 10 : 8);
  const root = usualName(
    spellWithin(chord.root + steps, to.signature - 6, sharpest),
  );
  if (chord.bass === undefined) return { ...chord, root };
  // The bass belongs to its chord, not to the key: A/C# also in D minor.
  const interval = spellWithin(chord.bass + steps - root, -5, 6);
  return { ...chord, root, bass: usualName(root + interval) };
}

/**
 * Rewrites a chord, or several with spaces between them, in the other notation
 * and optionally changes it. Text that isn't only chords stays as it is.
 */
export function convertChord(
  text: string,
  from: Notation,
  to: Notation,
  change = (chord: ChordName) => chord,
): string {
  const whole = parseChord(text, from);
  if (whole) return writeChord(change(whole), to);
  const parts = text.split(/(\s+)/).map((part) => {
    const chord = parseChord(part, from);
    return chord ? writeChord(change(chord), to) : part.trim() ? undefined : part;
  });
  return parts.includes(undefined) ? text : parts.join("");
}

const mapBrackets = (chordpro: string, change: (text: string) => string) =>
  chordpro.replace(/\[([^\]\n]*)\]/g, (_, text: string) => `[${change(text)}]`);

/** Transposes the (Czech) chords of a ChordPro text and nothing else in it. */
export const transposeChords = (chordpro: string, from: Key, to: Key) =>
  mapBrackets(chordpro, (text) =>
    convertChord(text, "czech", "czech", (chord) => transposeChord(chord, from, to)),
  );

/** Rewrites the chords and the key directive of a ChordPro text. */
export function convertChords(chordpro: string, from: Notation, to: Notation): string {
  return mapBrackets(chordpro, (text) => convertChord(text, from, to)).replace(
    /\{key:\s*([^}]*)\}/gi,
    (_, key: string) => `{key: ${convertChord(key, from, to)}}`,
  );
}

/** Names of the unique chords in square brackets, without anything else. */
export function findChords(chordpro: string): ChordName[] {
  const names = new Set(
    Array.from(chordpro.matchAll(/\[([^\]\n]*)\]/g), (match) => match[1]),
  );
  return [...names].flatMap((name) => parseChord(name) ?? []);
}

/** Chords that show which B is meant; "Bb" always means the same. */
const findPlainChords = (chordpro: string) =>
  findChords(chordpro.replace(/\[[^\]\n]*B[b♭][^\]\n]*\]/g, ""));

/** Whether the B in a sheet could be the English one: only without any H. */
export function canBeEnglish(chordpro: string): boolean {
  const notes = findPlainChords(chordpro).flatMap(({ root, bass }) => [root, bass]);
  return notes.includes(-2) && !notes.includes(5);
}

/**
 * How much closer to the other chords the B chords have to be as English ones.
 * On our 493 songs, 2 flags only the wrong ones and finds 70 % of English sheets.
 */
const ENGLISH_MARGIN = 2;

/**
 * Whether the chords were probably written with the English B, which we would
 * read a semitone lower. Judged by the other chords: among A, D and E, "Bm" is
 * the Czech Hm, but among F and C, "B" is the Czech B.
 */
export function looksEnglish(chordpro: string): boolean {
  if (!canBeEnglish(chordpro)) return false;
  // Compare chords by their major key: Am counts as C, Bdim as C.
  const position = (chord: ChordName) =>
    chord.root - (isMinorChord(chord) ? 3 : isDiminished(chord) ? 5 : 0);
  const chords = findPlainChords(chordpro);
  const suspects = chords.filter(({ root }) => root === -2).map(position);
  const others = chords.filter(({ root }) => root !== -2).map(position);
  if (!suspects.length || !others.length) return false;
  const average = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const center = average(others);
  const advantage = average(
    suspects.map((b) => Math.abs(b - center) - Math.abs(b + 7 - center)),
  );
  return advantage >= ENGLISH_MARGIN;
}
