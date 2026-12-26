import { getFontSizeInRange, type LayoutSettings } from "../hooks/viewSettingsStore";
import { getElementFontSize, setElementFontSize } from "./fontSize";

/** The number of columns that gives the largest font, and that font size. */
function chooseColumns(
  single: DOMRect,
  width: number,
  height: number,
  gap: number,
  fontSize: number,
  maxColumns: number,
) {
  let bestSize = 0;
  let bestColumns = 1;
  for (let columns = 1; columns <= maxColumns; columns++) {
    const scale = Math.min(
      width / (single.width * columns + gap * (columns - 1)),
      height / Math.ceil(single.height / columns),
    );
    const size = getFontSizeInRange(scale * fontSize);
    if (size <= bestSize * 1.1) break;
    bestSize = size;
    bestColumns = columns;
  }
  return { columns: bestColumns, size: bestSize };
}

/**
 * How many measures a row of strumming can hold, from the whole line down to
 * one: the line split evenly into two rows, three rows and so on, so that no
 * row is left with a single leftover measure (4 is split 2 + 2, never 3 + 1).
 */
export function rowLengthOptions(measures: number): number[] {
  const options = Array.from({ length: measures }, (_, i) => Math.ceil(measures / (i + 1)));
  return [...new Set(options)];
}

interface StrumGrid {
  element: HTMLElement;
  /** From the whole line in a row to one measure (rowLengthOptions). */
  options: number[];
  /** Breaks each line after this many measures. */
  wrap: (rowLength: number) => void;
}

function strumGrids(content: HTMLElement): StrumGrid[] {
  return Array.from(content.querySelectorAll<HTMLElement>(".strum-grid"), (element) => {
    const lines = Array.from(element.children, (line) => Array.from(line.children));
    return {
      element,
      options: rowLengthOptions(Math.max(...lines.map((measures) => measures.length))),
      wrap: (rowLength) => {
        for (const measures of lines) {
          measures.forEach((measure, index) =>
            measure.classList.toggle("strum-measure--wrapped", index > 0 && index % rowLength === 0),
          );
        }
      },
    };
  });
}

/**
 * Wraps each grid into as few rows as it takes to fit. All grids are wrapped
 * before any is measured, so that the browser lays the song out once per step.
 */
function wrapUntil(grids: StrumGrid[], fits: (grid: HTMLElement) => boolean) {
  let tooWide = grids;
  for (let step = 0; tooWide.length > 0; step++) {
    for (const { options, wrap } of tooWide) wrap(options[step]);
    tooWide = tooWide.filter(
      ({ element, options }) => step + 1 < options.length && !fits(element),
    );
  }
}

/** Wraps strumming that would overflow. */
export function wrapOverflowingStrumming(content: HTMLElement) {
  // a pixel of tolerance: scrollWidth and clientWidth are rounded
  wrapUntil(strumGrids(content), (grid) => grid.scrollWidth <= grid.clientWidth + 1);
}

/**
 * Wraps strumming where that makes the fitted song noticeably larger. Expects
 * the content to be free to overflow (measuring-container).
 * @param fittedSize - the font size that the content, as it is now, would get
 */
function wrapLimitingStrumming(content: HTMLElement, fittedSize: () => number) {
  const grids = strumGrids(content);
  const widthOf = (element: Element) => element.getBoundingClientRect().width;

  let best = { size: 0, width: 0 };
  const steps = Math.max(0, ...grids.map(({ options }) => options.length));
  for (let step = 0; step < steps; step++) {
    for (const { options, wrap } of grids) wrap(options[step] ?? 1);
    const size = fittedSize();
    if (size > best.size * 1.1) {
      best = { size, width: Math.max(...Array.from(content.querySelectorAll(".paragraph"), widthOf)) };
    }
  }
  // Each grid wraps only as much as it takes to get to that width.
  wrapUntil(grids, (grid) => widthOf(grid.closest(".paragraph")!) <= best.width + 0.5);
}

export function fitSong(
  content: HTMLElement,
  width: number,
  height: number,
  layout: LayoutSettings,
) {
  const sheet = content.querySelector<HTMLElement>("#song-content-wrapper");
  if (!sheet || width <= 0) return;

  const mode = layout.fitScreenMode;
  const smart = layout.multiColumns && layout.smartColumns;
  if (mode === "none") {
    if (!smart) sheet.style.columnCount = layout.multiColumns ? "2" : "1";
    // Zoomed in, the lines wrap at the screen edge; zoomed out, the song is
    // narrower and centered. Measured without the flush section bars, whose
    // narrower gutter would otherwise influence the outcome.
    delete content.dataset.fitLimit;
    wrapOverflowingStrumming(content);
    content.dataset.fitLimit =
      content.getBoundingClientRect().width >= width - 1 ? "width" : "none";
    return;
  }
  // Fitted to the width only, the song scrolls: any height will do.
  const maxHeight = mode === "fitX" ? Infinity : height;
  if (maxHeight <= 0) return;

  let fontSize = getElementFontSize(content);
  content.classList.add("measuring-container");
  try {
    sheet.style.columnCount = layout.multiColumns && !smart && mode === "fitXY" ? "2" : "1";
    const chooseFit = (bounds: DOMRect) => {
      const gap = parseFloat(getComputedStyle(sheet).columnGap);
      return chooseColumns(bounds, width, maxHeight, gap, fontSize, smart && mode === "fitXY" ? 4 : 1);
    };
    wrapLimitingStrumming(content, () => chooseFit(content.getBoundingClientRect()).size);
    let bounds = content.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const { columns } = chooseFit(bounds);
    if (columns > 1) {
      sheet.style.columnCount = String(columns);
      bounds = content.getBoundingClientRect();
    }

    // Fixed gaps and heading margins do not scale with the font. Correct the
    // estimate once at its new size, without repeating the column search.
    for (let pass = 0; pass < 2; pass++) {
      const widthScale = width / bounds.width;
      const heightScale = maxHeight / bounds.height;
      const widthLimited = widthScale <= heightScale;
      const scale = widthLimited ? widthScale : heightScale;
      // Whether the song spans the full width (SongView.css lets the section
      // bars bleed to the screen edge then). Set before re-measuring, so the
      // correction pass sees the gutter that comes with it.
      content.dataset.fitLimit = widthLimited ? "width" : "height";
      const size = getFontSizeInRange(scale * fontSize);
      if (Math.abs(size - fontSize) <= 0.1) break;
      setElementFontSize(content, size);
      fontSize = size;
      if (pass === 0) bounds = content.getBoundingClientRect();
    }
  } finally {
    content.classList.remove("measuring-container");
  }
}
