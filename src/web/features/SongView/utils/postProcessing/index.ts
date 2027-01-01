import { markChordRows } from "./chordRows";
import { markWarningComments } from "./comments";
import { formatExplicitRepeatCounts } from "./repeatCounts";
import { detectRepeatedChordPatterns } from "./repeatedChords";
import {
  layOutSectionNames,
  markSungInterludes,
  processExpandedSections,
  processSectionTitles,
  SECTION_TYPES,
} from "./sections";
import { markStrummingOnly, placeTimeSignatures, renderStrumRows } from "./strumming";
import { restoreNestedTabs } from "./tabs";
import { groupSplitWords, splitMultiWordColumns } from "./words";

export { compareChordLists } from "./repeatedChords";

/**
 * Turns ChordSheetJS's HTML into the song view's markup. Each step lives in its
 * own module; the order matters:
 * - sections: expanded/shorthand recalls first, so later steps see the final
 *   paragraphs; section markers once strum rows exist, laid out once tabs and
 *   repeated chords are known
 * - strumming: the lines of strumming blocks become strum grids; the time
 *   signatures of interludes go under their names once those are laid out
 * - comments, tabs: warnings, nested tabs put back
 * - repeatedChords: marks chords that repeat an earlier section
 * - repeatCounts: "(2x)" next to lyric repeat signs becomes a badge
 * - chordRows: marks lines of only chords, with or without such a badge
 * - words: must run last, it wraps columns that earlier steps expect in rows
 *
 * @param songTimeSignature - the song's own meter (e.g. "4/4"), shown in the
 *   heading: strumming in the same one does not repeat it
 */
export function postProcessChordPro(
  htmlString: string,
  classNames = SECTION_TYPES,
  songTimeSignature?: string,
): string {
  const parser = new DOMParser();
  let doc = parser.parseFromString(htmlString, "text/html");

  doc = processExpandedSections(doc);
  renderStrumRows(doc, songTimeSignature);
  markWarningComments(doc);
  processSectionTitles(doc);
  doc = restoreNestedTabs(doc);
  doc = detectRepeatedChordPatterns(doc, classNames);
  layOutSectionNames(doc);
  placeTimeSignatures(doc);
  markStrummingOnly(doc);
  formatExplicitRepeatCounts(doc);
  markSungInterludes(doc); // a count such as (2x) is no longer text
  markChordRows(doc);
  splitMultiWordColumns(doc);
  groupSplitWords(doc);
  return doc.body.innerHTML;
}
