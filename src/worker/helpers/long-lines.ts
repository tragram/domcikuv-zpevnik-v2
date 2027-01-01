import { findLongLines, MAX_LINE_LENGTH } from "src/lib/longLines";

const HEADING = `--- LINES OVER ${MAX_LINE_LENGTH} CHARACTERS ---`;

/**
 * The sheet and its long lines as "length: line". The AI is bad at counting:
 * without this list it leaves most long lines alone.
 */
export const withLongLines = (chordpro: string) => {
  const longLines = findLongLines(chordpro).map(({ length, text }) => `${length}: ${text}`);
  return `${chordpro}\n\n${HEADING}\n${longLines.join("\n") || "none"}`;
};

/** In case the AI copies the list into its result. */
export const withoutLongLines = (chordpro: string) => chordpro.split(HEADING)[0].trimEnd();
