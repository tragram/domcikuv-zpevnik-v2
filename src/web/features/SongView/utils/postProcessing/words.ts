/**
 * Word grouping for zoomed-in line wrapping: one column per word, and the
 * columns of a word split by a chord wrapped together.
 */

function columnLyrics(column: Element): string {
  return column.querySelector(":scope > .lyrics")?.textContent ?? "";
}

/** Splits before each word that follows a space (not a non-breaking one). */
const WORD_BOUNDARY = /(?<=[ \t])(?=[^ \t])/u;

/**
 * chordsheetjs does not split lyrics consistently: one column may hold several
 * words ("Nevěděli, co to vlastně zn" before a chord in "zn[C]amená"). Give
 * every further word its own chordless column, so that a word split by a chord
 * is grouped with just its own pieces, not with the whole phrase before it.
 * Only plain-text lyrics are split; ones with markup (repeat signs) are kept.
 */
export function splitMultiWordColumns(doc: Document): void {
  for (const lyrics of Array.from(doc.querySelectorAll(".column > .lyrics"))) {
    const [text, ...rest] = Array.from(lyrics.childNodes);
    if (!text || rest.length > 0 || text.nodeType !== Node.TEXT_NODE) continue;
    const [first, ...words] = (text.textContent ?? "").split(WORD_BOUNDARY);
    if (words.length === 0) continue;

    text.textContent = first;
    let previous = lyrics.parentElement;
    for (const word of words) {
      const column = doc.createElement("div");
      column.className = "column";
      const chord = doc.createElement("div");
      chord.className = "chord";
      const wordLyrics = doc.createElement("div");
      wordLyrics.className = "lyrics";
      wordLyrics.textContent = word;
      column.appendChild(chord);
      column.appendChild(wordLyrics);
      previous?.parentNode?.insertBefore(column, previous.nextSibling);
      previous = column;
    }
  }
}

/** Whether a line wrap between these two adjacent row children would split a word. */
function joinsWord(prev: Element, next: Element): boolean {
  if (!prev.matches(".column") || !next.matches(".column")) return false;
  // Keep a section marker on the same line as the first word it labels.
  if (prev.querySelector(".section-title")) return true;
  const before = columnLyrics(prev);
  const after = columnLyrics(next);
  // A chord ending the line with no syllable under it ("může [Hm7]") must not
  // be left alone on a wrapped line.
  if (after === "" && !next.nextElementSibling) return before !== "";
  return before !== "" && after !== "" && !/[ \t]$/u.test(before) && !/^[ \t]/u.test(after);
}

function wrapWord(doc: Document, columns: Element[]): void {
  const word = doc.createElement("span");
  word.className = "word";
  columns[0].parentNode?.insertBefore(word, columns[0]);
  for (const column of columns) word.appendChild(column);
}

/**
 * Wraps the columns of a word split by a chord ("lo[G]ve") in a `.word` span.
 * A zoomed-in row wraps between columns (after splitMultiWordColumns, one per
 * word); the CSS makes the span an inline-block, so such a word is not broken
 * unless it alone is wider than the screen. In the fitted (flex) layouts the
 * span is `display: contents`.
 *
 * Must run last: earlier steps rely on columns being direct children of rows.
 */
export function groupSplitWords(doc: Document): void {
  for (const row of Array.from(doc.querySelectorAll(".row"))) {
    let word: Element[] = [];
    for (const child of Array.from(row.children)) {
      const prev = word.at(-1);
      if (prev && !joinsWord(prev, child)) {
        if (word.length > 1) wrapWord(doc, word);
        word = [];
      }
      word.push(child);
    }
    if (word.length > 1) wrapWord(doc, word);
  }
}
