import { EMPTY_LINE } from "./preparseChordpro";
import {
  EXPANDED_SECTION_DIRECTIVE,
  SHORTHAND_SECTION_DIRECTIVE,
} from "./variantHandlers";

const NESTED_TAB_POSITION_PATTERN = /^%nested_tab_position:\s*(\d+)%$/;
const NESTED_TAB_SOURCE_PATTERN = /^%nested_tab_source:\s*(\d+)%$/;

interface ChordElement {
  element: Element;
  chord: string;
}

interface ChordMatch {
  /** For each chord of the current section: does it align with an identical chord in the pattern? */
  matches: boolean[];
  /** Edit distance between the pattern and the current chords (substitutions + insertions + deletions) */
  distance: number;
}

interface ChordGroup {
  /** Elements that make up this blank-line-delimited group. */
  elements: Element[];
  chords: ChordElement[];
}

const MAX_CHORD_MATCH_DISTANCE = 3;
const DEFAULT_SECTION_TYPES = ["verse", "chorus", "bridge", "interlude"];

/**
 * Maximum number of chord edits for a section to still count as a repeat of an
 * earlier one. Scales with section length so that short sections only match
 * (nearly) exactly — with a flat cap, a 2-chord verse would "repeat" any other
 * 2-chord verse no matter its chords.
 */
function maxAllowedDistance(chordCount: number): number {
  return Math.min(MAX_CHORD_MATCH_DISTANCE, Math.floor(chordCount / 3));
}

function getChords(elements: Element[]): ChordElement[] {
  const chords: ChordElement[] = [];
  for (const element of elements) {
    for (const chordElement of Array.from(element.querySelectorAll(".chord"))) {
      const chord = chordElement.textContent?.trim();
      if (chord) chords.push({ element: chordElement, chord });
    }
  }
  return chords;
}

/** Splits a rendered section at the empty-line markers preserved by preparsing. */
function getChordGroups(section: Element): ChordGroup[] {
  const groups: ChordGroup[] = [];
  let elements: Element[] = [];

  const finishGroup = () => {
    const chords = getChords(elements);
    if (chords.length > 0) groups.push({ elements, chords });
    elements = [];
  };

  for (const child of Array.from(section.children)) {
    if (child.classList.contains("empty-line")) {
      finishGroup();
    } else {
      elements.push(child);
    }
  }
  finishGroup();

  return groups;
}

function hasLyrics(elements: Element[]): boolean {
  return elements.some((element) =>
    Array.from(element.querySelectorAll(".lyrics")).some((lyrics) =>
      lyrics.textContent?.trim(),
    ),
  );
}

function queueRepeatedChordMutation(
  mutations: Array<() => void>,
  containers: Element[],
  chords: ChordElement[],
  match: ChordMatch,
) {
  mutations.push(() => {
    containers.forEach((container) =>
      container.classList.add("repeated-chords"),
    );
    match.matches.forEach((matched, index) => {
      if (!matched) chords[index].element.classList.add("force-shown");
    });
  });
}

/**
 * Marks sections whose chords repeat an earlier section of the same type with
 * the `repeated-chords` class; chords that differ from the matched pattern get
 * `force-shown` so they stay visible when repeated chords are hidden.
 *
 * 2-Pass Optimization: Reads DOM state first, caches modifications, then applies them all at once.
 */
function detectRepeatedChordPatterns(
  doc: Document,
  classNames = DEFAULT_SECTION_TYPES,
): Document {
  // Seen chord patterns per section type; labels are irrelevant — the feature
  // is purely about chords repeating, whatever section they came from.
  const seen: { [sectionType: string]: string[][] } = {};
  classNames.forEach((className) => {
    seen[className] = [];
  });

  const selector = classNames.map((className) => `.${className}`).join(",");
  const sections = Array.from(doc.querySelectorAll(selector));

  // Array to batch DOM writes
  const mutations: Array<() => void> = [];

  // Phase 1: Analyze / Read
  sections.forEach((element) => {
    const elementClass = classNames.find((className) =>
      element.classList.contains(className),
    );
    if (!elementClass) return;

    // First compare the complete section. This takes precedence over local
    // subsection matches, so an exact repeat also hides a one-off variation
    // that occurred in both copies of the section.
    const chordsWElements = getChords([element]);
    if (chordsWElements.length === 0) return;

    const onlyChords = chordsWElements.map((c) => c.chord);
    const matchResult = findBestChordPatternMatch(
      onlyChords,
      seen[elementClass],
    );

    // Remember every new variation so later sections can match it
    if (matchResult.distance > 0) {
      seen[elementClass].push(onlyChords);
    }

    const interludeMismatch =
      elementClass === "interlude" && matchResult.distance !== 0;
    const isWholeSectionRepeat =
      !interludeMismatch &&
      matchResult.distance <= maxAllowedDistance(onlyChords.length) &&
      hasLyrics([element]);

    if (isWholeSectionRepeat) {
      queueRepeatedChordMutation(
        mutations,
        [element],
        chordsWElements,
        matchResult,
      );
      return;
    }

    // If the whole section is new, look for its pattern repeating within the
    // section. Empty lines define the subsection boundaries.
    const seenSubsections: string[][] = [];
    for (const group of getChordGroups(element)) {
      const groupChords = group.chords.map(({ chord }) => chord);
      const groupMatch = findBestChordPatternMatch(
        groupChords,
        seenSubsections,
      );

      if (groupMatch.distance > 0) seenSubsections.push(groupChords);

      const subsectionInterludeMismatch =
        elementClass === "interlude" && groupMatch.distance !== 0;
      if (
        subsectionInterludeMismatch ||
        groupMatch.distance > maxAllowedDistance(groupChords.length) ||
        !hasLyrics(group.elements)
      ) {
        continue;
      }

      queueRepeatedChordMutation(
        mutations,
        group.elements,
        group.chords,
        groupMatch,
      );
    }
  });

  // Phase 2: Mutate / Write
  mutations.forEach((mutate) => mutate());

  return doc;
}

/**
 * Finds the best matching chord pattern from previously seen patterns
 * @param currentChords - Array of current chord names
 * @param knownPatterns - Array of previously seen chord patterns
 * @returns The best matching pattern with distance measure
 */
function findBestChordPatternMatch(
  currentChords: string[],
  knownPatterns: string[][],
): ChordMatch {
  let bestMatch: ChordMatch = { matches: [], distance: Infinity };
  for (let i = 0; i < knownPatterns.length; i++) {
    const match = compareChordLists(knownPatterns[i], currentChords);
    if (match.distance < bestMatch.distance) bestMatch = match;
  }
  return bestMatch;
}

/**
 * Compares the current chords against a reference pattern using edit-distance
 * alignment, so one inserted or removed chord doesn't shift-mismatch
 * everything after it (as a position-by-position comparison would).
 *
 * Exported for tests.
 *
 * @param pattern - Reference chord list (from a previously seen section)
 * @param currentChords - Chord list of the section being examined
 * @returns Per-current-chord match flags and the total edit distance
 */
export function compareChordLists(
  pattern: string[],
  currentChords: string[],
): ChordMatch {
  const m = pattern.length;
  const n = currentChords.length;

  // dp[i][j] = edit distance between pattern[0..i) and currentChords[0..j)
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (pattern[i - 1] === currentChords[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Backtrace the alignment to flag which current chords sit on exact matches
  const matches: boolean[] = new Array(n).fill(false);
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    if (
      pattern[i - 1] === currentChords[j - 1] &&
      dp[i][j] === dp[i - 1][j - 1]
    ) {
      matches[j - 1] = true;
      i--;
      j--;
    } else if (dp[i][j] === dp[i - 1][j - 1] + 1) {
      // substitution
      i--;
      j--;
    } else if (dp[i][j] === dp[i][j - 1] + 1) {
      // chord inserted into the current section
      j--;
    } else {
      // chord removed from the pattern
      i--;
    }
  }

  return { matches, distance: dp[m][n] };
}

/**
 * Processes HTML content to handle expanded/shorthand section directives
 *
 * @param htmlString - The HTML string to process
 * @returns Processed HTML with appropriate classes added and comments removed
 */
function processExpandedSections(doc: Document): Document {
  const commentElements = Array.from(doc.querySelectorAll(".comment"));
  const mutations: Array<() => void> = [];

  commentElements.forEach((element) => {
    if (!element.textContent) return;
    const commentText = element.textContent.trim();
    const isEmptyLine = `{comment: ${commentText}}` === EMPTY_LINE;
    // Check if it's one of our directive comments
    const isExpandedDirective =
      `{comment: ${commentText}}` === EXPANDED_SECTION_DIRECTIVE;
    const isShorthandDirective =
      `{comment: ${commentText}}` === SHORTHAND_SECTION_DIRECTIVE;

    if (isEmptyLine) {
      mutations.push(() => {
        const emptyLineDiv = doc.createElement("div");
        emptyLineDiv.className = "empty-line";

        // Target the parent row if it exists to cleanly remove the wrapper,
        // otherwise just target the comment element itself.
        const targetElement = element.closest(".row") || element;

        if (targetElement.parentNode) {
          targetElement.parentNode.replaceChild(emptyLineDiv, targetElement);
        }
      });
    } else if (isExpandedDirective || isShorthandDirective) {
      const paragraph = element.closest(".paragraph");
      const directiveRow = element.closest(".row");

      if (paragraph && directiveRow) {
        mutations.push(() => {
          // 1. Identify external rows ChordSheetJS greedily merged
          const siblingsToEject: Node[] = [];
          let current = paragraph.firstChild;

          // Because our directive is injected immediately after the start tag,
          // anything preceding it in the DOM must be an external element.
          while (current && current !== directiveRow) {
            siblingsToEject.push(current);
            current = current.nextSibling;
          }

          // 2. Eject them into a preceding standalone paragraph
          if (siblingsToEject.length > 0) {
            const externalPara = doc.createElement("div");
            // Wrap in 'paragraph' so it flows correctly, plus a custom class for styling
            externalPara.className = "paragraph standalone-comments";
            paragraph.parentNode?.insertBefore(externalPara, paragraph);
            siblingsToEject.forEach((node) => externalPara.appendChild(node));
          }

          // 3. Apply standard visibility classes
          if (isExpandedDirective) {
            paragraph.classList.add("expanded-section");
          } else {
            paragraph.classList.add("shorthand-section");
          }

          // 4. Clean up the internal directive tag
          element.remove();
        });
      }
    }
  });
  mutations.forEach((mutate) => mutate());
  return doc;
}

function createRepetitionCount(doc: Document, count: string): HTMLSpanElement {
  const badge = doc.createElement("span");
  badge.className = "repetition-count";
  const label = doc.createElement("span");
  label.className = "repetition-count-label";
  label.textContent = `×${count}`;
  badge.appendChild(label);
  return badge;
}

const REPEAT_COUNT_VALUE = String.raw`(?:[1-9]\d*\s*[x×]|[x×]\s*[1-9]\d*)`;
const PARENTHESIZED_REPEAT_COUNT = String.raw`\(\s*${REPEAT_COUNT_VALUE}\s*\)`;
const LEADING_REPEAT_COUNT = new RegExp(
  String.raw`(^|\s)(?:${PARENTHESIZED_REPEAT_COUNT}|${REPEAT_COUNT_VALUE})\s*$`,
  "iu",
);
const TRAILING_REPEAT_COUNT = new RegExp(
  String.raw`^\s*(?:${PARENTHESIZED_REPEAT_COUNT}|${REPEAT_COUNT_VALUE}(?=$|[\s.,;:!?…]))`,
  "iu",
);

function formatExplicitRepeatCounts(doc: Document): void {
  for (const paragraph of doc.querySelectorAll(".paragraph")) {
    const openings: Element[] = [];
    for (const sign of paragraph.querySelectorAll(".lyrics > .repetition")) {
      if (sign.textContent === "𝄆") {
        openings.push(sign);
        continue;
      }
      if (sign.textContent !== "𝄇") continue;

      const opening = openings.pop();
      if (!opening) continue;

      const prefix = opening.previousSibling;
      const suffix = sign.nextSibling;
      const prefixText = prefix?.nodeType === Node.TEXT_NODE ? prefix.textContent ?? "" : "";
      const suffixText = suffix?.nodeType === Node.TEXT_NODE ? suffix.textContent ?? "" : "";
      const leading = prefixText.match(LEADING_REPEAT_COUNT);
      const trailing = suffixText.match(TRAILING_REPEAT_COUNT);
      const leadingCount = leading?.[0].match(/\d+/u)?.[0];
      const trailingCount = trailing?.[0].match(/\d+/u)?.[0];
      const count = leadingCount ?? trailingCount;
      if (!count) continue;

      opening.insertAdjacentElement("beforebegin", createRepetitionCount(doc, count));
      if (prefix && leading) {
        prefix.textContent = prefixText.slice(0, -leading[0].length) + leading[1];
      }
      if (suffix && trailing && trailingCount === count) {
        suffix.textContent = suffixText.slice(trailing[0].length);
      }
    }
  }
}

function processSectionTitles(doc: Document): void {
  for (const comment of Array.from(doc.querySelectorAll(".comment"))) {
    const label = comment.textContent?.match(/%\s*section_title:\s*(.*?)\s*%/)?.[1];
    const commentRow = comment.closest(".row");
    if (label === undefined || !commentRow?.parentNode) continue;

    const title = doc.createElement("div");
    title.className = "section-title";
    const repeatPrefix = label.match(/^\((\d+)x\)(?:\s+|$)/u);
    const name = repeatPrefix ? label.slice(repeatPrefix[0].length) : label;
    if (name) {
      const marker = doc.createElement("span");
      marker.className = "section-marker";
      const letter = doc.createElement("span");
      letter.className = "section-marker-letter";
      letter.textContent = name;
      marker.appendChild(letter);
      title.appendChild(marker);
    } else if (!repeatPrefix) {
      title.textContent = label + ": ";
    }

    if (repeatPrefix) {
      title.appendChild(createRepetitionCount(doc, repeatPrefix[1]));
    }

    const column = doc.createElement("div");
    column.className = "column";
    column.appendChild(title);

    if (repeatPrefix && !commentRow.closest(".shorthand-section")) {
      const heading = doc.createElement("div");
      heading.className = "row section-repeat-heading";
      heading.appendChild(column);
      commentRow.replaceWith(heading);
      continue;
    }

    let row = commentRow.nextElementSibling;
    while (row && !(row instanceof HTMLDivElement && row.matches(".row"))) {
      row = row.nextElementSibling;
    }
    if (!row) {
      row = doc.createElement("div");
      row.className = "row";
      commentRow.parentNode.insertBefore(row, commentRow.nextSibling);
    }

    row.insertBefore(column, row.firstChild);
    commentRow.remove();
  }
}

function getInlineMarkerRow(paragraph: Element, markerOnlyRow?: Element | null): Element | undefined {
  if (paragraph.querySelector(".tab")) return;
  const rows = Array.from(paragraph.children).filter((row) =>
    row.matches(".row") && Array.from(row.querySelectorAll(".lyrics, .chord")).some(
      (cell) => cell.textContent?.trim(),
    ),
  );
  if (rows.length === 0) return markerOnlyRow ?? undefined;
  return rows.length === 1 ? rows[0] : undefined;
}

/** Choose each marker's layout once the chord rows and tabs are in place. */
function layOutSectionNames(doc: Document): void {
  for (const marker of Array.from(doc.querySelectorAll(".section-marker"))) {
    const name = marker.textContent ?? "";
    const nameLength = [...name.normalize("NFC")].length;
    marker.classList.toggle("section-marker--one-character", nameLength === 1);
    const singleLetter = /^\p{L}$/u.test(name);
    const paragraph = marker.closest(".paragraph");
    const isShorthand = paragraph?.classList.contains("shorthand-section");
    if (!paragraph || (isShorthand && !singleLetter)) {
      marker.classList.add(singleLetter ? "section-marker--single" : "section-marker--horizontal");
      continue;
    }

    const titleColumn = marker.closest(".column");
    const titleRow = titleColumn?.parentElement;
    const songRow = getInlineMarkerRow(paragraph, nameLength === 1 ? titleRow : undefined);
    if (songRow) {
      if (titleColumn && titleRow !== songRow && !titleRow?.classList.contains("section-repeat-heading")) {
        songRow.insertBefore(titleColumn, songRow.firstChild);
        if (titleRow?.childElementCount === 0) titleRow.remove();
      }
      marker.classList.add("section-marker--horizontal");
      continue;
    }

    if (singleLetter) {
      marker.classList.add("section-marker--single");
      continue;
    }

    marker.classList.add("section-marker--stacked");
    if (nameLength >= 3) {
      marker.classList.add("section-marker--sideways");
    }
    marker.remove();
    if (!titleColumn?.textContent) titleColumn?.remove();

    const content = doc.createElement("div");
    content.className = "section-definition-content";
    while (paragraph.firstChild) content.appendChild(paragraph.firstChild);
    paragraph.appendChild(marker);
    paragraph.appendChild(content);
  }
}

/** Adds spacing only to comments that are outside a recognised song section. */
function markStandaloneComments(doc: Document): Document {
  for (const element of Array.from(doc.querySelectorAll(".comment"))) {
    const paragraph = element.closest(".paragraph");
    if (
      paragraph?.matches(".verse, .chorus, .bridge, .interlude")
    ) {
      continue;
    }
    element.closest(".row")?.classList.add("standalone-comment");
  }
  return doc;
}

/** Moves natively parsed, extracted tabs back to their marked section position. */
function restoreNestedTabs(doc: Document): Document {
  const extractedTabs = new Map<string, { tab: Element; marker: Element }>();
  for (const element of Array.from(doc.querySelectorAll(".comment"))) {
    const match = element.textContent?.trim().match(NESTED_TAB_SOURCE_PATTERN);
    if (!match) continue;

    const markerParagraph = element.closest(".paragraph");
    const tab = markerParagraph?.previousElementSibling;
    if (tab?.classList.contains("tab") && markerParagraph) {
      extractedTabs.set(match[1], { tab, marker: markerParagraph });
    }
  }

  for (const element of Array.from(doc.querySelectorAll(".comment"))) {
    const match = element.textContent?.trim().match(NESTED_TAB_POSITION_PATTERN);
    if (!match) continue;

    const extracted = extractedTabs.get(match[1]);
    const target = element.closest(".row") || element;
    if (extracted && target.parentNode) {
      target.parentNode.replaceChild(extracted.tab, target);
      extracted.marker.remove();
    }
  }
  return doc;
}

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
function splitMultiWordColumns(doc: Document): void {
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
function groupSplitWords(doc: Document): void {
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

/**
 * Adds repeat classes to chord sections and processes repetitions etc.
 * @param htmlString - HTML string to process
 * @param classNames - Section class names to process
 * @returns Processed HTML string
 */
export function postProcessChordPro(
  htmlString: string,
  classNames = DEFAULT_SECTION_TYPES,
): string {
  const parser = new DOMParser();
  let doc = parser.parseFromString(htmlString, "text/html");

  doc = processExpandedSections(doc);
  processSectionTitles(doc);
  doc = restoreNestedTabs(doc);
  doc = markStandaloneComments(doc);
  doc = detectRepeatedChordPatterns(doc, classNames);
  layOutSectionNames(doc);
  formatExplicitRepeatCounts(doc);
  splitMultiWordColumns(doc);
  groupSplitWords(doc);
  return doc.body.innerHTML;
}
