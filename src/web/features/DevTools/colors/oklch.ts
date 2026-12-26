/** OKLCH values as written in main.css, and how much chroma sRGB allows them. */
import Color from "colorjs.io";

// oklch(L C H) or oklch(from var(--brand) L C H), with numeric L/C (or the
// `c` keyword) and H a number, `h`, or calc(h ± n).
const OKLCH = /^oklch\((from var\(--brand\) )?([\d.]+) ([\d.]+|c) (h|[\d.]+|calc\(h [+-] [\d.]+\))\)$/;
export type Oklch = { from: string; l: number; c: number | "c"; h: string };
export const parseOklch = (raw: string): Oklch | undefined => {
  const m = raw.match(OKLCH);
  return m ? { from: m[1] ?? "", l: +m[2], c: m[3] === "c" ? "c" : +m[3], h: m[4] } : undefined;
};
export const formatOklch = ({ from, l, c, h }: Oklch) =>
  `oklch(${from}${+l.toFixed(4)} ${c === "c" ? "c" : +c.toFixed(4)} ${h})`;

/** The hue in degrees; `h` and calc(h ± n) are relative to the brand's. */
export function resolveHue(h: string, brandHue: number): number {
  if (h === "h") return brandHue;
  const offset = h.match(/^calc\(h ([+-]) ([\d.]+)\)$/);
  return offset ? brandHue + (offset[1] === "-" ? -1 : 1) * +offset[2] : +h;
}

/** The highest chroma sRGB can show at this lightness and hue, rounded down to 4 decimals. */
export function maxChroma(l: number, h: number): number {
  // jnd 0: lower the chroma until it fits, never clip the channels.
  const fitted = new Color("oklch", [l, 0.4, h]).toGamut({ space: "srgb", method: "oklch.c", jnd: 0 });
  return Math.floor((fitted.coords[1] ?? 0) * 1e4) / 1e4;
}
