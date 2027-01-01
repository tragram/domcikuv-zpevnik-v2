import { EMPTY_LINE } from "../preparseChordpro";
import {
  EXPANDED_SECTION_DIRECTIVE,
  SHORTHAND_SECTION_DIRECTIVE,
} from "../variantHandlers";
import { isCommentOnlyRow } from "./comments";
import { createRepetitionCount } from "./dom";

export const SECTION_TYPES = ["verse", "chorus", "bridge", "interlude"];

/**
 * ChordSheetJS starts a paragraph only at a section start, so lines outside
 * any section join the paragraph of the section that follows them, which then
 * takes the type of whichever line came first: none. For a recall after such
 * a line,
 *
 *     [C]Loose line
 *     {chorus: R1}
 *
 * the expanded copy of R1 becomes one untyped paragraph with "Loose line" in
 * it. processExpandedSections moves "Loose line" out, but the copy stays
 * untyped, so it is not styled as a chorus nor hidden with its type. Its
 * shorthand twin, which preparsing emits right after it, is not affected:
 * take the type from that.
 */
function restoreExpandedSectionTypes(doc: Document): void {
  for (const expanded of Array.from(
    doc.querySelectorAll(".paragraph.expanded-section"),
  )) {
    const twin = expanded.nextElementSibling;
    if (!twin?.matches(".paragraph.shorthand-section")) continue;
    for (const type of SECTION_TYPES) {
      if (twin.classList.contains(type)) expanded.classList.add(type);
    }
  }
}

/**
 * Marks paragraphs from expanded/shorthand recall directives with their
 * classes, turns empty-line markers into `.empty-line`, and removes the
 * directive comments.
 */
export function processExpandedSections(doc: Document): Document {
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
  restoreExpandedSectionTypes(doc);
  return doc;
}

/** Replaces the section_title marker comments with section markers (badges). */
export function processSectionTitles(doc: Document): void {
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

/**
 * Marks interludes with lyrics, and their shorthand recalls. The others
 * disappear together with the chords: only a name would be left of them.
 */
export function markSungInterludes(doc: Document): void {
  for (const paragraph of Array.from(doc.querySelectorAll(".paragraph.interlude"))) {
    const isSung = Array.from(paragraph.querySelectorAll(".lyrics")).some((lyrics) =>
      /\p{L}/u.test(lyrics.textContent ?? ""));
    if (!isSung) continue;
    paragraph.classList.add("sung");
    const twin = paragraph.nextElementSibling;
    if (paragraph.matches(".expanded-section") && twin?.matches(".shorthand-section")) {
      twin.classList.add("sung");
    }
  }
}

function getInlineMarkerRow(paragraph: Element, nameLength: number, markerOnlyRow?: Element | null): Element | undefined {
  if (paragraph.querySelector(".tab")) return;
  const rows = Array.from(paragraph.children).filter((row) =>
    row.matches(".strum-row") || // also without chords
    (row.matches(".row") && Array.from(row.querySelectorAll(".lyrics, .chord")).some(
      (cell) => cell.textContent?.trim(),
    )),
  );
  if (rows.length === 0) return markerOnlyRow ?? undefined;
  // Strumming lines share one row, but still count as lines. Even one is high
  // enough for a bar with a short name and the time signature.
  const strumLines = rows[0].querySelectorAll(".strum-line").length;
  if (strumLines > 1 || (strumLines === 1 && nameLength <= 2)) return;
  return rows.length === 1 ? rows[0] : undefined;
}

/** Choose each marker's layout once the chord rows and tabs are in place. */
export function layOutSectionNames(doc: Document): void {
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
    const songRow = getInlineMarkerRow(paragraph, nameLength, nameLength === 1 ? titleRow : undefined);
    if (songRow) {
      if (titleColumn && titleRow && titleRow !== songRow) {
        // Comment lines between the name and the line it moves to belong to
        // the section: left there, they would sit above its name.
        let between: Element[] = [];
        let row: Element | null = titleRow;
        for (; row && row !== songRow; row = row.nextElementSibling) between.push(row);
        if (row !== songRow) between = [];
        songRow.insertBefore(titleColumn, songRow.firstChild);
        if (titleRow.childElementCount === 0) titleRow.remove();
        const afterSongRow = songRow.nextSibling;
        for (const comment of between) {
          if (comment.parentNode === songRow.parentNode && isCommentOnlyRow(comment)) {
            songRow.parentNode?.insertBefore(comment, afterSongRow);
          }
        }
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
    const count = marker.nextElementSibling;
    if (count) marker.appendChild(count);
    marker.remove();
    if (!titleColumn?.textContent) titleColumn?.remove();

    const content = doc.createElement("div");
    content.className = "section-definition-content";
    while (paragraph.firstChild) content.appendChild(paragraph.firstChild);
    paragraph.appendChild(marker);
    paragraph.appendChild(content);
  }
}
