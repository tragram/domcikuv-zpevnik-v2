import type { StrumStroke } from "src/lib/strumPattern";

/** Plain-text form of each stroke (kept in data-symbol, for tests and debugging). */
export const STROKE_SYMBOLS: Record<StrumStroke, string> = {
  down: "↓",
  up: "↑",
  mutedDown: "↓",
  mutedUp: "↑",
  stoppedDown: "↓✕",
  stoppedUp: "↑✕",
  mute: "✕",
  rest: "·",
};

/**
 * Stroke drawings in a 12×20 box, drawn as up strokes; down strokes are the
 * same drawing flipped. A strum over muted strings starts from a cross (at
 * the arrow's tail); a stroke stopped by a mute (dx, ux) ends in a cross
 * instead of a head.
 */
const ARROW = ["M6 19V3", "M1.5 7.5L6 2.5L10.5 7.5"];
const MUTED_ARROW = [
  "M6 15.5V3",
  "M1.5 7.5L6 2.5L10.5 7.5",
  "M1.5 12L10.5 19",
  "M10.5 12L1.5 19",
];
const STOPPED_ARROW = ["M6 19V5", "M1.5 1.5L10.5 8.5", "M10.5 1.5L1.5 8.5"];
const STROKE_PATHS: Record<StrumStroke, string[]> = {
  down: ARROW,
  up: ARROW,
  mutedDown: MUTED_ARROW,
  mutedUp: MUTED_ARROW,
  stoppedDown: STOPPED_ARROW,
  stoppedUp: STOPPED_ARROW,
  mute: ["M0.5 6L11.5 14", "M11.5 6L0.5 14"],
  rest: [],
};

const SVG_NS = "http://www.w3.org/2000/svg";

/** The SVG drawing of one stroke, styled (stroke width, colour) by CSS. */
export function createStrokeIcon(doc: Document, stroke: StrumStroke): Element {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 12 20");
  svg.setAttribute("aria-hidden", "true");
  const group = doc.createElementNS(SVG_NS, "g");
  if (stroke === "down" || stroke === "mutedDown" || stroke === "stoppedDown") {
    group.setAttribute("transform", "matrix(1 0 0 -1 0 20)");
  }
  for (const d of STROKE_PATHS[stroke]) {
    const path = doc.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    group.appendChild(path);
  }
  if (stroke === "rest") {
    const dot = doc.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", "6");
    dot.setAttribute("cy", "10");
    dot.setAttribute("r", "1.6");
    group.appendChild(dot);
  }
  svg.appendChild(group);
  return svg;
}
