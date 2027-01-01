/**
 * Strumming patterns — a simplified take on ChordPro issue #85
 * (https://github.com/ChordPro/chordpro/issues/85).
 *
 * ```chordpro
 * {start_of_strumming 4/4}
 * 𝄆 [C]d du -u du | [G]D dU ux du 𝄇 (2x)
 * {end_of_strumming}
 * ```
 *
 * The block stands on its own or inside another section (see preparseChordpro).
 * The time signature is optional. Every whitespace-separated group is one beat
 * and its strokes divide the beat evenly (`du` = two eighths, `udu` = a
 * triplet, `dudu` = four sixteenths):
 *   d  down                   u  up
 *   w  down on muted strings  m  up on muted strings
 *   x  mute (chuck: the hand stops the strings); right after d or u it ends
 *      that stroke instead (`dx`, `ux`: one stroke, stopped by a mute)
 *   -  rest — inside a group it is a silent slot (`-u` = rest, then up on
 *      the "and"); a group of dashes alone is a rest of 1, 1/2, 1/4… beat
 *      (`-`, `--`, `---`…)
 *   |  bar line (repeat signs and the end of the line also end a measure)
 * Upper-case D/U/W/M/X are the accented versions. A chord applies to the
 * stroke that follows it (`[C]d du` or `d[G]u`).
 *
 * The block may contain nothing else besides chords, repeat signs (𝄆 𝄇,
 * |: :|) with their counts ("(4x)", "x4") and comments.
 */

export type StrumStroke =
  | "down"
  | "up"
  | "mutedDown"
  | "mutedUp"
  /** dx / ux: a stroke stopped by a mute right away, in one slot */
  | "stoppedDown"
  | "stoppedUp"
  | "mute"
  | "rest";

export interface StrumSlot {
  stroke: StrumStroke;
  accented: boolean;
  /** Length in beats. */
  duration: number;
  /** Position in beats from the start of the measure. */
  start: number;
  /** Chords written right before this stroke (their source text). */
  chords: string[];
}

export interface StrumBeat {
  /** The group as written without its chords, e.g. "dU". */
  source: string;
  /** Length in beats: 1, except for rest-only groups (- = 1, -- = ½, …). */
  duration: number;
  slots: StrumSlot[];
}

export type StrumItem =
  | { type: "beat"; beat: StrumBeat }
  | { type: "bar" }
  | { type: "repeatStart" }
  | { type: "repeatEnd" }
  | { type: "repeatCount"; count: number }
  /** Chords with no stroke after them on the line. */
  | { type: "chords"; chords: string[] };

export interface TimeSignature {
  beats: number;
  unit: number;
}

export type StrumIssue =
  | { type: "invalidTimeSignature"; value: string }
  | { type: "unknownText"; text: string }
  | { type: "measureLength"; measure: number; beats: number; expected: number };

export interface StrumLine {
  /**
   * strum — has strokes and parses cleanly; chords — chords, repeat signs and
   * comments only (an ordinary chord line); invalid — contains anything else.
   */
  kind: "strum" | "chords" | "invalid";
  items: StrumItem[];
  /** Lengths in beats of the measures that contain strokes. */
  measures: number[];
  issues: StrumIssue[];
}

const STROKES: Record<string, StrumStroke> = {
  d: "down",
  u: "up",
  w: "mutedDown",
  m: "mutedUp",
  x: "mute",
  "-": "rest",
  D: "down",
  U: "up",
  W: "mutedDown",
  M: "mutedUp",
  X: "mute",
};

/** Measure lengths are sums of 1/n fractions, so compare with a tolerance. */
const EPSILON = 1e-6;

const TOKEN = new RegExp(
  [
    String.raw`(?<chord>\[[^\]]*\])`,
    String.raw`(?<directive>\{[^}]*\})`,
    String.raw`(?<repeatStart>𝄆|\|:|\/:)`,
    String.raw`(?<repeatEnd>𝄇|:\||:\/)`,
    String.raw`(?<count>\(\s*(?:\d+\s*[x×]|[x×]\s*\d+)\s*\)|\d+\s*[x×](?![\p{L}\d])|[x×]\d+(?![\p{L}\d]))`,
    String.raw`(?<bar>\|)`,
    String.raw`(?<space>\s+)`,
    String.raw`(?<stroke>[duwmxDUWMX-])`,
    String.raw`(?<other>[^\s\[\]{}|]+|.)`,
  ].join("|"),
  "gu",
);

export function parseTimeSignature(value: string): TimeSignature | null {
  const match = value.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!match) return null;
  const beats = Number(match[1]);
  const unit = Number(match[2]);
  return beats >= 1 && unit >= 1 ? { beats, unit } : null;
}

/** Parses one line of ChordPro source (chords in brackets) as strumming. */
export function parseStrumLine(
  line: string,
  timeSignature: TimeSignature | null = null,
): StrumLine {
  const items: StrumItem[] = [];
  const issues: StrumIssue[] = [];
  const measures: number[] = [];

  let pendingChords: string[] = [];
  let group: { source: string; symbols: Omit<StrumSlot, "duration" | "start">[] } | null =
    null;
  let position = 0; // beats since the start of the measure
  let hasStrokes = false;

  const endGroup = () => {
    if (!group) return;
    const { source, symbols } = group;
    group = null;
    const restOnly = symbols.every((symbol) => symbol.stroke === "rest");
    const duration = restOnly ? 1 / 2 ** (symbols.length - 1) : 1;
    // a rest-only group is one rest, however many dashes it is written with
    const slotsSource = restOnly ? [symbols[0]] : symbols;
    const slotDuration = duration / slotsSource.length;
    const slots = slotsSource.map((symbol, index) => ({
      ...symbol,
      chords: restOnly
        ? symbols.flatMap((s) => s.chords)
        : symbol.chords,
      duration: slotDuration,
      start: position + index * slotDuration,
    }));
    position += duration;
    items.push({ type: "beat", beat: { source, duration, slots } });
  };
  const endMeasure = () => {
    endGroup();
    if (position > 0) measures.push(position);
    position = 0;
  };

  for (const match of line.matchAll(TOKEN)) {
    const token = match.groups!;
    if (token.chord !== undefined) {
      const chord = token.chord.slice(1, -1).trim();
      if (chord) pendingChords.push(chord);
    } else if (token.directive !== undefined) {
      endGroup();
    } else if (token.repeatStart !== undefined) {
      endMeasure();
      items.push({ type: "repeatStart" });
    } else if (token.repeatEnd !== undefined) {
      endMeasure();
      items.push({ type: "repeatEnd" });
    } else if (token.count !== undefined) {
      endGroup();
      items.push({ type: "repeatCount", count: Number(token.count.match(/\d+/)![0]) });
    } else if (token.bar !== undefined) {
      endMeasure();
      items.push({ type: "bar" });
    } else if (token.space !== undefined) {
      endGroup();
    } else if (token.stroke !== undefined) {
      const symbol = token.stroke;
      hasStrokes = true;
      group ??= { source: "", symbols: [] };
      group.source += symbol;
      // dx / ux: one stroke that ends with a mute (accented if either is)
      const previous = group.symbols.at(-1);
      const stoppable =
        previous && (previous.stroke === "down" || previous.stroke === "up");
      if (STROKES[symbol] === "mute" && stoppable && pendingChords.length === 0) {
        previous.stroke = previous.stroke === "down" ? "stoppedDown" : "stoppedUp";
        previous.accented ||= symbol === "X";
        continue;
      }
      group.symbols.push({
        stroke: STROKES[symbol],
        accented: symbol !== symbol.toLowerCase(),
        chords: pendingChords,
      });
      pendingChords = [];
    } else {
      endGroup();
      issues.push({ type: "unknownText", text: token.other });
    }
  }
  endMeasure();
  if (pendingChords.length > 0) items.push({ type: "chords", chords: pendingChords });

  if (hasStrokes && timeSignature) {
    measures.forEach((beats, index) => {
      if (Math.abs(beats - timeSignature.beats) > EPSILON) {
        issues.push({
          type: "measureLength",
          measure: index + 1,
          beats: Math.round(beats * 1000) / 1000,
          expected: timeSignature.beats,
        });
      }
    });
  }

  const kind = issues.some((issue) => issue.type === "unknownText")
    ? "invalid"
    : hasStrokes
      ? "strum"
      : "chords";
  return { kind, items, measures: hasStrokes ? measures : [], issues };
}

/** The count to print under a stroke: 1 e & a 2 …, triplets 1 & a. */
export function beatCountLabel(start: number): string {
  const beat = Math.floor(start + EPSILON);
  const fraction = start - beat;
  const near = (value: number) => Math.abs(fraction - value) < EPSILON;
  if (near(0)) return String(beat + 1);
  if (near(0.5)) return "&";
  if (near(0.25)) return "e";
  if (near(0.75) || near(2 / 3)) return "a";
  if (near(1 / 3)) return "&";
  return "";
}

/** Human-readable (English) description of an issue, for in-song warnings. */
export function describeStrumIssue(issue: StrumIssue): string {
  switch (issue.type) {
    case "invalidTimeSignature":
      return `Invalid time signature "${issue.value}" (expected e.g. 4/4).`;
    case "unknownText":
      return "Strumming may contain only strokes (d u w m x - D U W M X), chords, bar lines, repeat signs and comments.";
    case "measureLength":
      return `Measure ${issue.measure} has ${issue.beats} beats instead of ${issue.expected}.`;
  }
}
