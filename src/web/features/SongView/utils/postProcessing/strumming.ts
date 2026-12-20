import {
  beatCountLabel,
  parseInterludeLine,
  type StrumItem,
  type StrumSlot,
} from "src/lib/strumPattern";
import { createElement, createRepetitionCount } from "./dom";
import { createStrokeIcon, STROKE_SYMBOLS } from "./strokeIcons";

/** Marker comment left by preparsing for an interlude's time signature. */
const TIME_SIGNATURE_PATTERN = /^%time_signature:\s*(\d+\/\d+)%$/;

/** A stroke cell: chord (if any) above the arrow, the count below. */
function createStrumSlot(
  doc: Document,
  slot: StrumSlot | null,
  chords: Element[],
): HTMLDivElement {
  const cell = createElement(
    doc,
    slot
      ? `strum-slot strum-slot--${slot.stroke}${slot.accented ? " strum-slot--accented" : ""}`
      : "strum-slot strum-slot--chord-only",
  );
  // always present (even empty), so every cell's arrow sits below the chord line
  const chord = createElement(doc, "chord");
  chords.forEach((source, index) => {
    if (index > 0) chord.appendChild(doc.createTextNode(" "));
    for (const node of Array.from(source.childNodes)) {
      chord.appendChild(node.cloneNode(true));
    }
  });
  cell.appendChild(chord);
  if (slot) {
    const stroke = createElement(doc, "strum-stroke");
    stroke.dataset.symbol = STROKE_SYMBOLS[slot.stroke];
    stroke.appendChild(createStrokeIcon(doc, slot.stroke));
    cell.appendChild(stroke);
    cell.appendChild(createElement(doc, "strum-count", beatCountLabel(slot.start)));
  }
  return cell;
}

/**
 * Builds a strumming row: measures (which wrap as a whole) of beats, each
 * beat of evenly sized stroke cells, with bar lines and repeat signs.
 */
function createStrumRow(
  doc: Document,
  items: StrumItem[],
  chordElements: Element[],
  timeSignature: string | undefined,
): HTMLDivElement {
  const row = createElement(doc, "row strum-row");
  const chordsOf = (sources: string[]) =>
    sources.map((index) => chordElements[Number(index)]).filter(Boolean);

  if (timeSignature) {
    const time = createElement(doc, "strum-time");
    for (const part of timeSignature.split("/")) {
      time.appendChild(createElement(doc, "strum-time-part", part));
    }
    row.appendChild(time);
  }

  let measure: HTMLDivElement | null = null;
  const currentMeasure = () =>
    (measure ??= row.appendChild(createElement(doc, "strum-measure")));
  const openRepeats: Element[] = [];
  let closedRepeat: Element | null = null;

  for (const item of items) {
    switch (item.type) {
      case "beat": {
        const beat = createElement(doc, "strum-beat");
        beat.style.setProperty("--strum-beat-length", String(item.beat.duration));
        for (const slot of item.beat.slots) {
          beat.appendChild(createStrumSlot(doc, slot, chordsOf(slot.chords)));
        }
        currentMeasure().appendChild(beat);
        break;
      }
      case "chords":
        currentMeasure().appendChild(
          createStrumSlot(doc, null, chordsOf(item.chords)),
        );
        break;
      case "bar":
        currentMeasure().appendChild(createElement(doc, "strum-bar"));
        measure = null;
        break;
      case "repeatStart": {
        measure = null;
        const sign = createElement(doc, "strum-repeat repetition", "𝄆");
        currentMeasure().appendChild(sign);
        openRepeats.push(sign);
        break;
      }
      case "repeatEnd":
        currentMeasure().appendChild(createElement(doc, "strum-repeat repetition", "𝄇"));
        measure = null;
        closedRepeat = openRepeats.pop() ?? null;
        break;
      case "repeatCount": {
        // like lyric repeats: the count goes ahead of the opening sign
        const badge = createRepetitionCount(doc, String(item.count));
        if (closedRepeat) {
          closedRepeat.parentNode?.insertBefore(badge, closedRepeat);
          closedRepeat = null;
        } else {
          currentMeasure().appendChild(badge);
        }
        break;
      }
    }
  }
  return row;
}

/**
 * Renders interlude lines that contain strumming as strum rows, and shows the
 * interlude's time signature (marker left by preparsing) at the start of its
 * first strum row. Chord-only lines keep their usual rendering.
 *
 * The line is re-read from ChordSheetJS's columns so that the chords are the
 * transposed, notation-converted ones.
 */
export function renderStrumRows(doc: Document): void {
  const pendingTimeSignatures = new Map<Element, string>();
  for (const row of Array.from(doc.querySelectorAll(".paragraph.interlude > .row"))) {
    const paragraph = row.parentElement!;
    const children = Array.from(row.children);

    const timeSignature = children.length === 1
      ? children[0].matches(".comment") &&
        children[0].textContent?.trim().match(TIME_SIGNATURE_PATTERN)?.[1]
      : undefined;
    if (timeSignature) {
      pendingTimeSignatures.set(paragraph, timeSignature);
      row.remove();
      continue;
    }

    if (children.length === 0 || !children.every((child) => child.matches(".column"))) {
      continue;
    }
    const chordElements: Element[] = [];
    let source = "";
    for (const column of children) {
      const chord = column.querySelector(":scope > .chord");
      if (chord?.textContent?.trim()) {
        source += `[${chordElements.length}]`;
        chordElements.push(chord);
      }
      source += column.querySelector(":scope > .lyrics")?.textContent ?? "";
    }

    const line = parseInterludeLine(source);
    if (line.kind !== "strum") continue;
    row.replaceWith(
      createStrumRow(doc, line.items, chordElements, pendingTimeSignatures.get(paragraph)),
    );
    pendingTimeSignatures.delete(paragraph);
  }
}
