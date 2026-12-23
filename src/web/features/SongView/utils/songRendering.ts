// Named imports (not the default export) so unused chordsheetjs classes can be
// tree-shaken — the default export retains the whole 3 MB bundle (PdfFormatter
// fonts, ChordsOverWords parser, jspdf...).
import { ChordProParser, HtmlDivFormatter } from "chordsheetjs";
import DOMPurify from "dompurify";
import memoize from "memoize-one";
import { SongData } from "src/lib/songData";
import { convertHTMLChordNotation } from "./chordNotation";
import { postProcessChordPro } from "./postProcessing";
import {
  czechToEnglish,
  preparseDirectives,
  type PreparseOptions,
} from "./preparseChordpro";
import { formatChordpro } from "src/lib/formatChordpro";
import { Key, KeyMode } from "src/lib/musicTypes";

/**
 * Default section classes used by chordsheetjs
 */
const DEFAULT_RENDERED_SECTIONS = ["verse", "chorus", "bridge", "interlude"];

// Module-level so the last-args cache survives across renders of the same song
// (e.g. repeated transposition); a per-call memoize would never hit
const memoizedCzechToEnglish = memoize(czechToEnglish);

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
  // Parse and process the chord pro content
  let song = parseChordPro(formatChordpro(songData.chordpro), {
    showEditorWarnings,
  });
  // Inject known key to help the transposer pick sharp/flat accidentals properly
  const effectiveKey = songData.key ?? fallbackKey;
  if (effectiveKey) {
    const isFlat = effectiveKey.isFlat();
    // Format the note (specifying flat/sharp and disabling Czech notation for the parser)
    const noteStr = effectiveKey.note.toString(
      isFlat ? "flat" : "sharp",
      false,
    );
    // Append 'm' for minor keys
    const modeStr = effectiveKey.mode === KeyMode.Minor ? "m" : "";

    // chordsheetjs Song objects are immutable, so we reassign using setKey
    song = song.setKey(noteStr + modeStr);
  }

  // Use ChordSheetJS native transposition
  if (transposeSteps !== 0) {
    song = song.transpose(transposeSteps);
  }

  // Format the song to HTML using Div Formatter
  const formatter = new HtmlDivFormatter();
  let songText = formatter.format(song);

  // Apply Central European notation if requested
  songText = convertHTMLChordNotation(songText, centralEuropeanNotation);

  // Process repetitions
  const html = postProcessChordPro(songText, DEFAULT_RENDERED_SECTIONS);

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
