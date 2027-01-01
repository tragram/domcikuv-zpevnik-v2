// Fits the finished sheets best: with 45, twice as many good songs were listed.
export const MAX_LINE_LENGTH = 48;
// Choruses and sections with a label have a left margin.
const INDENT = 5;

export interface LongLine {
  /** Counted from zero. */
  index: number;
  length: number;
  text: string;
}

/** Sung lines too long for a phone. Chord letters count too. */
export const findLongLines = (chordpro: string): LongLine[] => {
  const longLines: LongLine[] = [];
  let indent = 0;
  let skip = false;
  chordpro.split("\n").forEach((line, index) => {
    const text = line.trim();
    const start = text.match(/^\{start_of_(\w+)[^:}]*(?::\s*([^}]*))?\}/);
    if (start) {
      const [, type, label] = start;
      skip = type === "tab" || type === "interlude";
      indent = type === "chorus" || (type !== "variant" && label?.trim()) ? INDENT : 0;
    } else if (text.startsWith("{end_of_")) {
      skip = false;
      indent = 0;
    }
    const isSung = /\p{L}/u.test(text.replace(/\[[^\]]*\]/g, ""));
    if (skip || text.startsWith("{") || !isSung) return;
    const length = text.replace(/[[\]]/g, "").length + indent;
    if (length > MAX_LINE_LENGTH) longLines.push({ index, length, text });
  });
  return longLines;
};
