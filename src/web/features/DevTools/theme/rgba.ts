/** Reading colors from the browser. */
import Color from "colorjs.io";
import { layeredContrast } from "../colors/contrast";

/** 8-bit sRGB. */
export type Rgba = [r: number, g: number, b: number, a: number];

export const toHex = ([r, g, b]: Rgba) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
export const fade = ([r, g, b, a]: Rgba, opacity: number): Rgba => [r, g, b, Math.round((a * opacity) / 100)];
export const rgbaCss = ([r, g, b, a]: Rgba) => `rgb(${r} ${g} ${b} / ${(a / 255).toFixed(3)})`;
// Shows how much of a color is transparent.
export const CHECKERS = "repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0 / 10px 10px";
/** The style of a color sample. */
export const chip = (color?: Rgba) =>
  color ? { background: `linear-gradient(${rgbaCss(color)}, ${rgbaCss(color)}), ${CHECKERS}` } : undefined;
export const describeRgba = (c: Rgba) => `${toHex(c)}${c[3] < 255 ? ` α${(c[3] / 255).toFixed(2)}` : ""}`;
export const isSameRgba = (a?: Rgba, b?: Rgba) => !!a && !!b && a.every((v, i) => v === b[i]);
export const toUnit = ([r, g, b, a]: Rgba) => ({ rgb: [r / 255, g / 255, b / 255], alpha: a / 255 });

let canvas: CanvasRenderingContext2D | undefined;
/** A computed color, whatever its color space, as the screen shows it. */
export function toRgba(computed: string): Rgba {
  canvas ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  canvas.clearRect(0, 0, 1, 1);
  canvas.fillStyle = "transparent";
  canvas.fillStyle = computed;
  canvas.fillRect(0, 0, 1, 1);
  return Array.from(canvas.getImageData(0, 0, 1, 1).data) as Rgba;
}

/** Runs `read` with a function that computes a CSS color as seen inside the <body> of a page. */
function withProbe<T>(doc: Document, read: (compute: (css: string) => string) => T): T {
  const probe = doc.createElement("div");
  doc.body.appendChild(probe);
  try {
    return read((css) => {
      probe.style.color = "";
      probe.style.color = css;
      return doc.defaultView!.getComputedStyle(probe).color;
    });
  } finally {
    probe.remove();
  }
}

/** Each CSS color as seen inside the <body> of a page. */
export const resolveColors = (doc: Document, colors: string[]): Record<string, Rgba> =>
  withProbe(doc, (compute) => Object.fromEntries(colors.map((css) => [css, toRgba(compute(css))])));

export const readHue = (doc: Document, css: string): number =>
  withProbe(doc, (compute) => new Color(compute(css)).to("oklch").coords[2] ?? 0);

/** WCAG contrast of a text on layers, listed from the top. */
export const contrastOn = (text: Rgba, layers: Rgba[]) => layeredContrast(toUnit(text), layers.map(toUnit));
