/** OKLCH values as written in main.css, and how much chroma sRGB allows them. */
import Color from "colorjs.io";

// oklch(L C H) or oklch(from var(--brand) L C H), also from another variable, with
// numeric L/C (or the `c` keyword) and H a number, `h`, or calc(h ± n).
const OKLCH = /^oklch\((from var\(--[\w-]+\) )?([\d.]+) ([\d.]+|c) (h|[\d.]+|calc\(h [+-] [\d.]+\))\)$/;
export type Oklch = { from: string; l: number; c: number | "c"; h: string };
export const parseOklch = (raw: string): Oklch | undefined => {
  const m = raw.match(OKLCH);
  return m ? { from: m[1] ?? "", l: +m[2], c: m[3] === "c" ? "c" : +m[3], h: m[4] } : undefined;
};
export const formatOklch = ({ from, l, c, h }: Oklch) =>
  `oklch(${from}${+l.toFixed(4)} ${c === "c" ? "c" : +c.toFixed(4)} ${h})`;

// The way main.css writes every see-through color.
const SEE_THROUGH = /^color-mix\(in oklab, (.+) ([\d.]+)%, transparent\)$/;
/** A value as a color and how much of it shows, in percent. */
export function splitOpacity(value: string): { color: string; opacity: number } {
  const m = value.match(SEE_THROUGH);
  return m ? { color: m[1], opacity: +m[2] } : { color: value, opacity: 100 };
}
/** Works for any color, also var(--x), which then still follows the variable. */
export const withOpacity = (color: string, opacity: number) =>
  opacity >= 100 ? color : `color-mix(in oklab, ${color} ${opacity}%, transparent)`;

/** A variable of main.css, also with an opacity. */
export const isThemeColor = (value: string) => /^var\(--[\w-]+\)$/.test(splitOpacity(value).color);
/** "--brand at 40%" */
export function describeValue(value: string): string {
  const { color, opacity } = splitOpacity(value);
  const name = isThemeColor(value) ? color.slice(4, -1) : color;
  return opacity < 100 ? `${name} at ${opacity}%` : name;
}

/** The color a relative value is derived from. */
export const baseOf = ({ from }: Oklch) => from.match(/--[\w-]+/)?.[0] ?? "--brand";

/** The degrees `h` or calc(h ± n) adds to the brand's hue; undefined for an absolute hue. */
export function hueOffset(h: string): number | undefined {
  if (h === "h") return 0;
  const offset = h.match(/^calc\(h ([+-]) ([\d.]+)\)$/);
  return offset ? (offset[1] === "-" ? -1 : 1) * +offset[2] : undefined;
}
export const formatHueOffset = (offset: number) =>
  offset === 0 ? "h" : `calc(h ${offset < 0 ? "-" : "+"} ${Math.abs(offset)})`;

/** The hue in degrees; `h` and calc(h ± n) are relative to the brand's. */
export function resolveHue(h: string, brandHue: number): number {
  const offset = hueOffset(h);
  return offset === undefined ? +h : brandHue + offset;
}

const round = (degrees: number) => +degrees.toFixed(1);
/** Degrees from 0 to 360. */
export const wrapHue = (degrees: number) => ((degrees % 360) + 360) % 360;
/** The degrees from one hue to another, the short way round. */
export const turnBetween = (from: number, to: number) => wrapHue(to - from + 180) - 180;

/** The same colour with its hue written as an offset from the brand's, the short way round. */
export const toRelativeHue = (value: Oklch, brandHue: number): Oklch => ({
  ...value,
  from: value.from || "from var(--brand) ",
  h: formatHueOffset(round(turnBetween(brandHue, resolveHue(value.h, brandHue)))),
});

/** The same colour with its hue in degrees, no longer following the brand. */
export const toAbsoluteHue = (value: Oklch, brandHue: number): Oklch => ({
  ...value,
  // The `c` keyword still needs the brand.
  from: value.c === "c" ? value.from : "",
  h: String(round(wrapHue(resolveHue(value.h, brandHue)))),
});

/** Reads #f99003, f99003, rgb(249 144 3) or 249, 144, 3; undefined for anything else, also with an alpha. */
export function rgbToOklch(text: string): Oklch | undefined {
  const raw = text.trim();
  const css =
    /^(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})$/.test(raw) ? `rgb(${raw.split(/[\s,]+/).join(" ")})`
    : /^[\da-f]{6}$/i.test(raw) ? `#${raw}`
    : raw;
  if (!/^(#|rgb)/i.test(css)) return undefined;
  try {
    const color = new Color(css);
    if (color.alpha < 1 || !color.inGamut("srgb")) return undefined;
    const [l, c, h] = color.to("oklch").coords.map((v) => v ?? 0);
    // Grays have no hue, only rounding noise.
    const isGray = c < 0.0005;
    return { from: "", l: +l.toFixed(4), c: isGray ? 0 : +c.toFixed(4), h: isGray ? "0" : String(+h.toFixed(2)) };
  } catch {
    return undefined;
  }
}

const chromaLimits = new Map<string, number>();
/** The highest chroma sRGB can show at this lightness and hue, rounded down to 4 decimals. */
export function maxChroma(l: number, h: number): number {
  // Slow, and the pickers ask for the same ones on every move.
  const key = `${l} ${h}`;
  let limit = chromaLimits.get(key);
  if (limit === undefined) {
    if (chromaLimits.size > 20_000) chromaLimits.clear();
    chromaLimits.set(key, (limit = findMaxChroma(l, h)));
  }
  return limit;
}

function findMaxChroma(l: number, h: number): number {
  // jnd 0: lower the chroma until it fits, never clip the channels.
  const fitted = new Color("oklch", [l, 0.4, h]).toGamut({ space: "srgb", method: "oklch.c", jnd: 0 });
  return Math.floor((fitted.coords[1] ?? 0) * 1e4) / 1e4;
}
