/**
 * Maps for chord name conversion and substitution
 */
const CHORD_NOTATION_MAP = {
  b: "♭",
  "#": "♯",
};

// An altered extension goes up as a whole, so that the 5 of Dm7♭5 does too
const CHORD_MODIFIER_REGEX = /(\d[♯♭]\d+|♯|♭|2|4|6|7|9|maj?|sus|add|dim|\+|\([^()]*\))/g;

/**
 * Adds typographic accidentals and superscripts. The name stays as written,
 * except that minor chords are always "m", as many sheets mix Ami and Am.
 * @param chordText - The chord text to format
 * @returns Formatted chord HTML
 */
export function formatChord(chordText: string): string {
  if (!chordText) return "";

  // Only right after the root, to leave e.g. "omit3" alone
  let formatted = chordText.replace(/([A-H][#b♯♭]?)mi(?:n(?:or)?)?/g, "$1m");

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
