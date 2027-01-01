// Named imports (not the default export) so unused chordsheetjs classes can be
// tree-shaken — the default export retains the whole 3 MB bundle (PdfFormatter
// fonts, ChordsOverWords parser, jspdf...).
import { ChordProParser, HtmlDivFormatter } from "chordsheetjs";
import DOMPurify from "dompurify";
import memoize from "memoize-one";
import { convertChord, convertChords, transposeChord } from "src/lib/chords";
import { SongData } from "src/lib/songData";
import { convertHTMLChordNotation } from "./chordNotation";
import { postProcessChordPro } from "./postProcessing";
import { preparseDirectives, type PreparseOptions } from "./preparseChordpro";
import { formatChordpro } from "src/lib/formatChordpro";
import { Key } from "src/lib/musicTypes";

/**
 * Default section classes used by chordsheetjs
 */
const DEFAULT_RENDERED_SECTIONS = ["verse", "chorus", "bridge", "interlude"];

// Module-level so the last-args cache survives across renders of the same song
// (e.g. repeated transposition); a per-call memoize would never hit
const memoizedCzechToEnglish = memoize((chordpro: string) =>
  convertChords(chordpro, "czech", "english"),
);

/**
 * Parses ChordPro format content with various transformations
 * @param chordProContent - Raw ChordPro content
 * @param songKey - The song's key
 * @param transposeSteps - Number of semitones to transpose
 * @returns Parsed song object
 */
function parseChordPro(chordProContent: string, options: PreparseOptions) {
  const withEnglishChords = memoizedCzechToEnglish(chordProContent);

  // Process the directive sections
  const preparsedContent = preparseDirectives(
    withEnglishChords,
    undefined,
    undefined,
    undefined,
    options,
  );

  // Parse using ChordSheetJS
  const parser = new ChordProParser();
  return parser.parse(preparsedContent);
}

/**
 * Renders a song with specified formatting options
 * @param songData - Song data to render
 * @param transposeSteps - Number of semitones to transpose
 * @param centralEuropeanNotation - Whether to use Central European notation (H/B system)
 * @param fallbackKey - Key to use when songData has no explicit key (songData.key wins)
 * @param options - showEditorWarnings: also show authoring warnings (editor preview only)
 * @returns Rendered HTML
 */
export function renderSong(
  songData: SongData,
  transposeSteps: number,
  centralEuropeanNotation: boolean,
  fallbackKey?: Key,
  { showEditorWarnings = false }: PreparseOptions = {},
): string {
  // Without a key and normalization, ChordSheetJS leaves the chords as written
  // (otherwise Cadd9 becomes C(9), Asus2 A2 and Em/C# Em/Db).
  const song = parseChordPro(formatChordpro(songData.chordpro), {
    showEditorWarnings,
  }).setKey(null);

  // Format the song to HTML using Div Formatter
  let songText = new HtmlDivFormatter({ normalizeChords: false }).format(song);

  // Transpose, spell and name the chords ourselves: ChordSheetJS turns A# in a
  // song in B into Bb, but also F# in a song in C into Gb.
  const key = songData.key ?? fallbackKey;
  const targetKey = key?.transposed(transposeSteps);
  songText = convertHTMLChordNotation(songText, (name) =>
    convertChord(
      name,
      "english",
      centralEuropeanNotation ? "czech" : "english",
      (chord) => (key && targetKey ? transposeChord(chord, key, targetKey) : chord),
    ),
  );

  // Process repetitions
  const html = postProcessChordPro(
    songText,
    DEFAULT_RENDERED_SECTIONS,
    songData.timeSignature,
  );

  // This HTML is injected via dangerouslySetInnerHTML, and chordsheetjs does NOT
  // escape lyrics/comments/titles — so a crafted chordpro (which can reach other
  // users via shared songbooks, pinned drafts, and live sessions) could inject
  // markup. DOMPurify's defaults stop scripts but still let through <style>,
  // links, images and forms, so allow only what the pipeline itself emits.
  return DOMPurify.sanitize(html, SONG_HTML_ALLOWLIST);
}

/**
 * Everything the render pipeline emits: chordsheetjs (div, h1-h3, and br
 * between the lines of tab blocks), chordNotation (sup, span), postProcessing
 * (div, span, and the stroke icons' svg). A new element or attribute there
 * must be added here, or it is silently stripped.
 */
const SONG_HTML_ALLOWLIST = {
  ALLOWED_TAGS: [
    "#text", "div", "span", "sup", "br", "h1", "h2", "h3",
    "svg", "g", "path", "circle",
  ],
  ALLOWED_ATTR: [
    "class", "viewBox", "aria-hidden", "transform", "d", "cx", "cy", "r",
  ],
};

/**
 * The one inline style that strumming needs (setSpan in strumming.ts). All
 * others stay forbidden: a crafted one could cover the page or load an image.
 */
export const isAllowedStyle = (style: string) => /^--strum-span: \d{1,4}$/.test(style);

// Optional call: without a DOM, DOMPurify has no hooks (nor does it sanitize)
DOMPurify.addHook?.("uponSanitizeAttribute", (_node, attribute) => {
  if (attribute.attrName === "style" && isAllowedStyle(attribute.attrValue)) {
    attribute.forceKeepAttr = true;
  }
});
