/**
 * Maps for chord name conversion and substitution
 */
const CHORD_NOTATION_MAP = {
  b: "♭",
  "#": "♯",
};

const CHORD_MODIFIER_REGEX = /(♯|♭|2|4|6|7|9|maj|sus|dim|\+|\([^()]*\))/g;

/**
 * Formats a chord with proper notation and superscripts
 * @param chordText - The chord text to format
 * @returns Formatted chord HTML
 */
export function formatChord(chordText: string): string {
  if (!chordText) return "";

  let formatted = chordText;

  // --- Opinionated naming fixes ---
  // Restore sus4 (only if it's just 'sus' and not 'sus2')
  formatted = formatted.replace(/sus(?![24])/g, "sus4");
  // ChordSheetJS shortens major qualities (e.g. maj9 -> ma9). Restore the
  // conventional spelling before applying superscript formatting.
  formatted = formatted.replace(/ma(?=[24679])/g, "maj");

  // Replace flat and sharp signs
  for (const [symbol, replacement] of Object.entries(CHORD_NOTATION_MAP)) {
    formatted = formatted.replace(new RegExp(symbol, "g"), replacement);
  }

  // Add superscript to modifiers
  return formatted.replace(CHORD_MODIFIER_REGEX, "<sup>$1</sup>");
}
/**
 * Renames the chords in the rendered HTML and adds formatting
 * @param songText - HTML song text to process
 * @param rename - Turns a chord name into the one to show
 * @returns Processed HTML with converted chord notation
 */
export function convertHTMLChordNotation(
  songText: string,
  rename: (chord: string) => string = (chord) => chord,
): string {
  const parser = new DOMParser();
  songText = songText
    .replaceAll("𝄆", `<span class="repetition">𝄆</span>`)
    .replaceAll("𝄇", `<span class="repetition">𝄇</span>`);
  const doc = parser.parseFromString(songText, "text/html");

  // Process all chords in one go
  const chords = doc.querySelectorAll(`.chord`);

  // Create a document fragment for batch processing
  for (let i = 0; i < chords.length; i++) {
    const chord = chords[i];
    chord.innerHTML = formatChord(rename(chord.textContent ?? ""));
  }

  return doc.body.innerHTML;
}
