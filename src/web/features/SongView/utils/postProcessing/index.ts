import { markStandaloneComments, markWarningComments } from "./comments";
import { formatExplicitRepeatCounts } from "./repeatCounts";
import { detectRepeatedChordPatterns } from "./repeatedChords";
import {
  layOutSectionNames,
  processExpandedSections,
  processSectionTitles,
  SECTION_TYPES,
} from "./sections";
import { renderStrumRows } from "./strumming";
import { restoreNestedTabs } from "./tabs";
import { groupSplitWords, splitMultiWordColumns } from "./words";

export { compareChordLists } from "./repeatedChords";

/**
 * Turns ChordSheetJS's HTML into the song view's markup. Each step lives in its
 * own module; the order matters:
 * - sections: expanded/shorthand recalls first, so later steps see the final
 *   paragraphs; section markers once strum rows exist, laid out once tabs and
 *   repeated chords are known
 * - strumming: interlude lines with strokes become strum rows
 * - comments, tabs: warnings, standalone comments, nested tabs put back
 * - repeatedChords: marks chords that repeat an earlier section
 * - repeatCounts: "(2x)" next to lyric repeat signs becomes a badge
 * - words: must run last, it wraps columns that earlier steps expect in rows
 */
export function postProcessChordPro(
  htmlString: string,
  classNames = SECTION_TYPES,
): string {
  const parser = new DOMParser();
  let doc = parser.parseFromString(htmlString, "text/html");

  doc = processExpandedSections(doc);
  renderStrumRows(doc);
  markWarningComments(doc);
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
