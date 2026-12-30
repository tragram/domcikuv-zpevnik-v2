/** What the color picker moves around, and how it is written as CSS. */
import {
  baseOf, formatHueOffset, formatOklch, hueOffset, parseOklch, resolveHue, rgbToOklch, toAbsoluteHue, toRelativeHue, turnBetween, withOpacity, wrapHue,
  type Oklch,
} from "../colors/oklch";
import { toHex, type Rgba } from "./rgba";

/** The hues in a mode: of the brand, and of the color that goes with it (partnerOf in tokens.ts). */
export type Hues = { brand: number; partner: number };
export type Paint = Oklch & { c: number };

export const baseHue = (hues: Hues, base: string) => (base === "--brand" ? hues.brand : hues.partner);
export const hueOf = (paint: Paint, hues: Hues) => wrapHue(resolveHue(paint.h, baseHue(hues, baseOf(paint))));

type Binding = {
  hues: Hues;
  /** The base colors it may be derived from. */
  bases: string[];
  /** If the color changes with the brand now; then it should go on doing so. */
  followsBrand: boolean;
};

/** Any color as one that can be moved; `computed` is what the browser makes of it. */
export function toPaint(color: string, computed: Rgba, { hues, bases, followsBrand }: Binding): Paint {
  const parsed = parseOklch(color);
  if (parsed && parsed.c !== "c") return { ...parsed, c: parsed.c };
  const read = rgbToOklch(toHex(computed)) as Paint;
  const isGray = read.c < 0.005;
  if (!bases.length || (!followsBrand && !isGray)) return read;
  if (isGray) return { ...read, from: `from var(${bases[0]}) `, h: "h" };
  // Read from 8 bits per channel, the hue of a faint color is off by a few degrees.
  const tolerance = read.c < 0.03 ? 8 : 2;
  const same = bases.find((base) => Math.abs(turnBetween(baseHue(hues, base), +read.h)) < tolerance);
  if (same) return { ...read, from: `from var(${same}) `, h: "h" };
  return bases.includes("--brand") ? { ...toRelativeHue(read, hues.brand), c: read.c } : read;
}

/** The same with another hue in degrees; a hue that follows a base color goes on doing so. */
export function turnTo(paint: Paint, degrees: number, hues: Hues): Paint {
  if (hueOffset(paint.h) === undefined) return { ...paint, h: String(degrees) };
  return { ...paint, h: formatHueOffset(Math.round(turnBetween(baseHue(hues, baseOf(paint)), degrees))) };
}

/** Written so that it looks the same in every mode, unlike what is derived from the partner of the brand. */
export function toOwnColor(paint: Paint, opacity: number, hues: Hues): string {
  const color = baseOf(paint) === "--brand"
    ? paint
    : hueOffset(paint.h) === undefined ? { ...paint, from: "" } : toRelativeHue({ ...paint, from: "", h: String(hueOf(paint, hues)) }, hues.brand);
  return withOpacity(formatOklch(color), opacity);
}

/** An own color without a reference to the brand, for the brand itself. */
export const toFixedColor = (color: string, hues: Hues): string => {
  const parsed = parseOklch(color);
  return parsed ? formatOklch(toAbsoluteHue(parsed, hues.brand)) : color;
};
