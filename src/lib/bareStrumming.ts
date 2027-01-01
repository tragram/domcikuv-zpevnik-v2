import { parseStrumLine } from "./strumPattern";

/**
 * Interludes used to recognize strumming by themselves. Now it needs a block:
 *
 *   {start_of_interlude 4/4: Intro}      {start_of_interlude: Intro}
 *   [C]d du -u du                    ->  {start_of_strumming 4/4}
 *   {end_of_interlude}                   [C]d du -u du
 *                                        {end_of_strumming}
 *                                        {end_of_interlude}
 *
 * This is a guess: sung "du du du" looks the same.
 */
const INTERLUDE = /^\{start_of_interlude(?:\s+([^:}]*?))?\s*(:[^}]*)?\}$/;
/** Stays between two lines of strumming: comments and empty lines. */
const FILLER = /^(?:\{comment:[^}]*\})?$/;

/** Dashes between chords alone are no strumming. */
const looksLikeStrumming = (line: string) =>
  parseStrumLine(line).kind === "strum" &&
  /[a-z]/i.test(line.replace(/\[[^\]]*\]|\{[^}]*\}|\d+\s*x|x\s*\d+/gi, ""));

/** Lines of strumming in interludes, and where their interlude starts, both counted from zero. */
function findInInterludes(lines: string[]) {
  const found: { index: number; head: number }[] = [];
  let head = -1;
  let inBlock = false;
  lines.forEach((text, index) => {
    const line = text.trim();
    const [, edge, type] = /^\{(start|end)_of_(\w+)/.exec(line) ?? [];
    if (type && /^(?:tab|strumming|variant)$/.test(type)) inBlock = edge === "start";
    else if (type) {
      head = edge === "start" && type === "interlude" ? index : -1;
      inBlock = false;
    } else if (head >= 0 && !inBlock && looksLikeStrumming(line)) found.push({ index, head });
  });
  return found;
}

export const findBareStrumming = (chordpro: string): number[] =>
  findInInterludes(chordpro.split("\n")).map(({ index }) => index);

/** Puts it into blocks, which take over the time signature of the interlude. */
export function wrapBareStrumming(chordpro: string): string {
  const lines = chordpro.split("\n");
  const heads = new Map(findInInterludes(lines).map(({ index, head }) => [index, head]));
  const withStrumming = new Set(heads.values());
  const result: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const head = heads.get(i);
    if (head === undefined) {
      const label = INTERLUDE.exec(lines[i].trim())?.[2] ?? "";
      result.push(withStrumming.has(i) ? `{start_of_interlude${label}}` : lines[i]);
      continue;
    }
    let end = i;
    for (let next = i + 1; next < lines.length; next++) {
      if (heads.has(next)) end = next;
      else if (!FILLER.test(lines[next].trim())) break;
    }
    const timeSignature = INTERLUDE.exec(lines[head].trim())?.[1];
    result.push(
      `{start_of_strumming${timeSignature ? ` ${timeSignature}` : ""}}`,
      ...lines.slice(i, end + 1),
      "{end_of_strumming}",
    );
    i = end;
  }
  return result.join("\n");
}
