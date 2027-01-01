/**
 * Repeated chord detection: marks sections (or blank-line-delimited parts of
 * them) whose chords repeat an earlier section of the same type, so their
 * chords can be hidden.
 */

import { SECTION_TYPES } from "./sections";

interface ChordElement {
  element: Element;
  /** The name to compare (see comparableName), not the one shown. */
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

/**
 * A lone chord is not a progression: two sections that share it (say, a shouted
 * echo and a recitative) needn't have anything to do with each other.
 */
const MIN_PATTERN_CHORDS = 2;

/**
 * Maximum number of chord edits for a section to still count as a repeat of an
 * earlier one. Scales with section length so that short sections only match
 * (nearly) exactly — with a flat cap, a 2-chord verse would "repeat" any other
 * 2-chord verse no matter its chords.
 */
function maxAllowedDistance(chordCount: number): number {
  return Math.min(MAX_CHORD_MATCH_DISTANCE, Math.floor(chordCount / 3));
}

/** One name for the ways to write the same chord, such as Cma7 and Cmaj7. */
const comparableName = (chord: string) =>
  chord
    .replace(/maj?(?=\d)/, "maj")
    .replace(/sus(?!\d)/, "sus4");

/** The chords above lyrics. Those of a strumming pattern are not a part of the progression. */
function getChords(elements: Element[]): ChordElement[] {
  const chords: ChordElement[] = [];
  for (const element of elements) {
    for (const chordElement of Array.from(element.querySelectorAll(".chord"))) {
      const chord = chordElement.textContent?.trim();
      if (chord && !chordElement.closest(".strum-row")) chords.push({ element: chordElement, chord: comparableName(chord) });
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
export function detectRepeatedChordPatterns(
  doc: Document,
  classNames = SECTION_TYPES,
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
      onlyChords.length >= MIN_PATTERN_CHORDS &&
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
        groupChords.length < MIN_PATTERN_CHORDS ||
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
