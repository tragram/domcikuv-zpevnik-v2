import {
  beatCountLabel,
  parseStrumLine,
  type StrumItem,
  type StrumSlot,
} from "src/lib/strumPattern";
import { createElement, createRepetitionCount } from "./dom";
import { createStrokeIcon, STROKE_SYMBOLS } from "./strokeIcons";

/** Marker comments that preparsing puts around the lines of a strumming block. */
const BLOCK_START = /^%strumming_start(?::\s*(\d+\/\d+))?%$/;
const BLOCK_END = /^%strumming_end%$/;

/** One measure of a strumming line, before it is laid out on the grid. */
interface Measure {
  /** Before the strokes: repeat count, opening repeat sign. */
  lead: Element;
  slots: StrumSlot[];
  /** Chords with no stroke after them; they take the place of the strokes. */
  looseChords: string[];
  /** After the strokes: closing repeat sign or bar line. */
  tail: Element;
}

/** A line with strumming, and the chord elements it refers to. */
interface StrumLine {
  row: Element;
  measures: Measure[];
  chordElements: Element[];
}

/** Stroke positions are sums of 1/n fractions: round them to compare them. */
const positionKey = (beats: number) => Math.round(beats * 1e6);

/**
 * How many grid columns an element takes (or has, for the grid). The only
 * inline style that the sanitizer in songRendering lets through.
 */
function setSpan(element: Element, columns: number): void {
  element.setAttribute("style", `--strum-span: ${columns}`);
}

function createRepeatSign(doc: Document, side: "start" | "end"): HTMLDivElement {
  const sign = createElement(doc, `strum-repeat strum-repeat--${side}`);
  sign.dataset.symbol = side === "start" ? "𝄆" : "𝄇";
  return sign;
}

function createTimeSignature(doc: Document, timeSignature: string): HTMLDivElement {
  const time = createElement(doc, "strum-time");
  for (const part of timeSignature.split("/")) {
    time.appendChild(createElement(doc, "strum-time-part", part));
  }
  return time;
}

/** Splits a parsed line into measures, each with the signs around it. */
function toMeasures(doc: Document, items: StrumItem[]): Measure[] {
  const measures: Measure[] = [];
  let current: Measure | null = null;
  /** Collects the signs in front of the next measure. */
  let nextLead = createElement(doc, "strum-lead");

  const openMeasure = () => {
    if (!current) {
      const tail = createElement(doc, "strum-tail");
      current = { lead: nextLead, slots: [], looseChords: [], tail };
      nextLead = createElement(doc, "strum-lead");
      measures.push(current);
    }
    return current;
  };
  /** Ends the measure with a bar line, unless a repeat sign does it. */
  const closeMeasure = (sign = createElement(doc, "strum-bar")) => {
    current?.tail.appendChild(sign);
    current = null;
  };

  const openRepeats: Element[] = [];
  /** The signs of the repeat that has just been closed, for a count after it. */
  let closed: { start?: Element; end: Element } | null = null;

  for (const item of items) {
    const justClosed = closed;
    closed = null;
    switch (item.type) {
      case "beat":
        openMeasure().slots.push(...item.beat.slots);
        break;
      case "chords":
        closeMeasure();
        openMeasure().looseChords = item.chords;
        break;
      case "bar":
        closeMeasure();
        break;
      case "repeatStart": {
        closeMeasure();
        const start = nextLead.appendChild(createRepeatSign(doc, "start"));
        openRepeats.push(start);
        break;
      }
      case "repeatEnd": {
        const end = createRepeatSign(doc, "end");
        // nothing to close on this line: the sign leads the next measure
        if (current) closeMeasure(end);
        else nextLead.appendChild(end);
        closed = { start: openRepeats.pop(), end };
        break;
      }
      case "repeatCount": {
        const badge = createRepetitionCount(doc, String(item.count));
        // like lyric repeats: the count goes ahead of the opening sign, or
        // after the closing one if the repeat started on an earlier line
        if (justClosed?.start) justClosed.start.insertAdjacentElement("beforebegin", badge);
        else if (justClosed) justClosed.end.insertAdjacentElement("afterend", badge);
        else nextLead.appendChild(badge);
        break;
      }
    }
  }
  // The last measure gets no bar line, unless one is written after it.
  // Signs with no measure after them go behind the last one.
  for (const sign of Array.from(nextLead.children)) {
    measures[measures.length - 1]?.tail.appendChild(sign);
  }
  return measures;
}

/** A cell with a chord (if any) and, below it, a stroke with its count (if any). */
function createStrumSlot(doc: Document, chords: Element[], slot?: StrumSlot): HTMLDivElement {
  const cell = createElement(doc, "strum-slot");
  // always present (even empty), so every cell's arrow sits below the chord line
  const chord = cell.appendChild(createElement(doc, "chord"));
  chords.forEach((source, index) => {
    if (index > 0) chord.appendChild(doc.createTextNode(" "));
    for (const node of Array.from(source.childNodes)) {
      chord.appendChild(node.cloneNode(true));
    }
  });
  if (!slot) return cell;

  const count = beatCountLabel(slot.start);
  cell.classList.add(`strum-slot--${slot.stroke}`);
  cell.classList.toggle("strum-slot--accented", slot.accented);
  cell.classList.toggle("strum-slot--on-beat", /^\d/.test(count));
  cell.classList.toggle("strum-slot--whole-beat", slot.duration >= 1);
  const stroke = cell.appendChild(createElement(doc, "strum-stroke"));
  stroke.dataset.symbol = STROKE_SYMBOLS[slot.stroke];
  stroke.appendChild(createStrokeIcon(doc, slot.stroke));
  cell.appendChild(createElement(doc, "strum-count", count));
  return cell;
}

/**
 * Lays strumming lines out on one grid, so that the same beat is at the same
 * place in all of them. Every measure is split into the same columns, one for
 * each position where any of the measures has a stroke, between a column for
 * the signs before it and one for those after it. A line can therefore wrap
 * after any measure and still line up (columnLayout.ts does that).
 * The cells are not given a position, only a span: each measure must therefore
 * fill all of its columns, or the next one would start too early.
 */
function createStrumGrid(doc: Document, lines: StrumLine[]): HTMLDivElement {
  const slotsOfAll = lines.flatMap(({ measures }) => measures.flatMap(({ slots }) => slots));
  const positions = [...new Set(slotsOfAll.map((slot) => positionKey(slot.start)))]
    .sort((a, b) => a - b);

  const grid = createElement(doc, "strum-grid");
  const longestLine = Math.max(...lines.map(({ measures }) => measures.length));
  setSpan(grid, longestLine * (positions.length + 2));
  for (const { measures, chordElements } of lines) {
    const chordsOf = (sources: string[]) =>
      sources.map((index) => chordElements[Number(index)]).filter(Boolean);
    const line = grid.appendChild(createElement(doc, "strum-line"));
    for (const { lead, slots, looseChords, tail } of measures) {
      const measure = line.appendChild(createElement(doc, "strum-measure"));
      const addCell = (cell: Element, columns: number) => {
        setSpan(cell, columns);
        measure.appendChild(cell);
      };
      measure.appendChild(lead);
      const starts = slots.map((slot) => positions.indexOf(positionKey(slot.start)));
      slots.forEach((slot, index) => {
        // up to the next stroke; the last one fills a shorter measure up
        const end = starts[index + 1] ?? positions.length;
        addCell(createStrumSlot(doc, chordsOf(slot.chords), slot), end - starts[index]);
      });
      if (slots.length === 0) {
        addCell(createStrumSlot(doc, chordsOf(looseChords)), positions.length);
      }
      measure.appendChild(tail);
    }
  }
  return grid;
}

/** Re-reads a rendered line as strumming. Chord-only lines and others are left alone. */
function readStrumLine(doc: Document, row: Element): StrumLine | undefined {
  const children = Array.from(row.children);
  if (children.length === 0 || !children.every((child) => child.matches(".column"))) return;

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
  const { kind, items } = parseStrumLine(source);
  return kind === "strum" ? { row, chordElements, measures: toMeasures(doc, items) } : undefined;
}

/** Removes a marker comment, with its row unless there is something else in it. */
function removeMarker(comment: Element): void {
  const row = comment.closest(".row");
  comment.remove();
  if (row?.childElementCount === 0) row.remove();
}

/**
 * Renders the strumming blocks, which preparsing left between two marker
 * comments: consecutive lines with strokes share one row with a grid. The
 * block's time signature goes before the first one, unless it is the song's
 * own, which the heading already shows.
 *
 * The lines are re-read from ChordSheetJS's columns so that the chords are the
 * transposed, notation-converted ones.
 */
export function renderStrumRows(doc: Document, songTimeSignature?: string): void {
  for (const comment of Array.from(doc.querySelectorAll(".comment"))) {
    const text = comment.textContent?.trim() ?? "";
    if (BLOCK_END.test(text)) removeMarker(comment);
    const start = BLOCK_START.exec(text);
    if (!start) continue;

    const groups: StrumLine[][] = [];
    const isEnd = (element: Element) =>
      Array.from(element.querySelectorAll(".comment")).some((other) =>
        BLOCK_END.test(other.textContent?.trim() ?? ""));
    let row = comment.closest(".row")?.nextElementSibling;
    for (; row && !isEnd(row); row = row.nextElementSibling) {
      const line = readStrumLine(doc, row);
      if (!line) continue;
      const group = groups.at(-1);
      if (group?.at(-1)?.row === row.previousElementSibling) group?.push(line);
      else groups.push([line]);
    }

    groups.forEach((lines, index) => {
      const strumRow = createElement(doc, "row strum-row");
      if (index === 0 && start[1] && start[1] !== songTimeSignature) {
        strumRow.appendChild(createTimeSignature(doc, start[1]));
      }
      strumRow.appendChild(createStrumGrid(doc, lines));
      lines[0].row.replaceWith(strumRow);
      for (const { row } of lines.slice(1)) row.remove();
    });
    removeMarker(comment);
  }
}

/**
 * Moves an interlude's time signature under its name, where it takes no room
 * from the strumming. Elsewhere it stays before the strumming: it belongs to
 * the pattern, not to what is sung.
 */
export function placeTimeSignatures(doc: Document): void {
  for (const time of Array.from(doc.querySelectorAll(".paragraph.interlude .strum-time"))) {
    const marker = time.closest(".paragraph")?.querySelector(".section-marker");
    // there is room for one
    if (marker && !marker.querySelector(".strum-time")) marker.appendChild(time);
  }
}

/**
 * Marks interludes with nothing but strumming, and their shorthand recalls:
 * with strumming hidden, only a name would be left of them.
 */
export function markStrummingOnly(doc: Document): void {
  for (const paragraph of Array.from(doc.querySelectorAll(".paragraph.interlude"))) {
    if (!paragraph.querySelector(".strum-row")) continue;
    const hasMore = Array.from(paragraph.querySelectorAll(".lyrics, .chord, .comment, .tab"))
      .some((element) => element.textContent?.trim() && !element.closest(".strum-row"));
    if (hasMore) continue;
    paragraph.classList.add("strumming-only");
    const twin = paragraph.nextElementSibling;
    if (paragraph.matches(".expanded-section") && twin?.matches(".shorthand-section")) {
      twin.classList.add("strumming-only");
    }
  }
}
