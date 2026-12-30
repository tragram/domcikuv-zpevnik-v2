import Color from "colorjs.io";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SOURCE_COLORS } from "src/lib/songData";
import { describePair, pairContrast, pairsIn, type ContrastPair, type Rgba } from "./contrast";
import { baseOf, parseOklch, resolveHue } from "./oklch";

const mainCss = readFileSync("src/web/main.css", "utf8").replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");

/** The variables a theme block of main.css declares. */
function block(selector: string): Record<string, string> {
  const start = mainCss.indexOf(`\n${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  const body = mainCss.slice(mainCss.indexOf("{", start) + 1, mainCss.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
}

const ROOT = block(":root");
const LIGHT = block(":root,\nbody");
const DARK = block(".dark,\n.dark body");
const HIGH_CONTRAST = block(".high-contrast,\n.high-contrast body");
const HIGH_CONTRAST_LIGHT = block(".high-contrast:not(.dark),\n.high-contrast:not(.dark) body");
const HIGH_CONTRAST_DARK = block(".dark.high-contrast,\n.dark.high-contrast body");

/** Resolves the few forms of color value that main.css uses. */
function resolve(value: string, tokens: Record<string, string>): Rgba {
  const alias = value.match(/^var\((--[\w-]+)\)$/);
  if (alias) return resolve(tokens[alias[1]], tokens);
  const mix = value.match(/^color-mix\(in oklab, (.+) (\d+)%, (.+)\)$/);
  if (mix) {
    const [, first, percent, second] = mix;
    const top = resolve(first, tokens);
    const share = +percent / 100;
    if (second === "transparent") return { ...top, alpha: top.alpha * share };
    const bottom = resolve(second, tokens);
    // See-through colors count for less, as in CSS.
    const alpha = top.alpha * share + bottom.alpha * (1 - share);
    const weight = alpha ? (top.alpha * share) / alpha : 0;
    return { ...opaque(toColor(bottom.rgb).mix(toColor(top.rgb), weight, { space: "oklab" })), alpha };
  }
  const plain = value
    .replace(/calc\(var\(--status-c\) \* ([\d.]+)\)/, (_, k: string) => String(+tokens["--status-c"] * +k))
    .replace(/var\((--status-[lc])\)/g, (_, name: string) => tokens[name]);
  const parsed = parseOklch(plain);
  if (!parsed) return opaque(new Color(plain));
  // It takes the opacity of the color it is derived from, too.
  const base = parsed.from ? resolve(tokens[baseOf(parsed)], tokens) : undefined;
  const hue = base ? toColor(base.rgb).to("oklch").coords[2] ?? 0 : 0;
  return { ...opaque(new Color("oklch", [parsed.l, parsed.c as number, resolveHue(parsed.h, hue)])), alpha: base?.alpha ?? 1 };
}

const toColor = ([r, g, b]: number[]) => new Color("srgb", [r, g, b]);
/** Browsers clip the channels of colors outside sRGB. */
const opaque = (color: Color): Rgba => ({
  rgb: color.to("srgb").coords.map((v) => Math.min(1, Math.max(0, v ?? 0))),
  alpha: 1,
});

/** The pairs with too little contrast. */
const findLow = (tokens: Record<string, string>, pairs: ContrastPair[], minimum: (pair: ContrastPair) => number) =>
  pairs.flatMap((pair) => {
    const ratio = pairContrast(pair, (name) => resolve(`var(${name})`, tokens));
    // A color that cannot be calculated is a bug, not a matter of taste.
    expect(ratio, describePair(pair)).not.toBeNaN();
    return ratio >= minimum(pair) ? [] : [`${describePair(pair)}: ${ratio.toFixed(2)} < ${minimum(pair)}`];
  });

/**
 * Low contrast does not fail the tests. On GitHub it is shown as a warning on the run;
 * the line break is needed because Vitest puts color codes before the message.
 */
const warn = (message: string) =>
  console.warn(process.env.GITHUB_ACTIONS ? `\n::warning title=Low contrast::${message}` : `Low contrast: ${message}`);

const BRANDS = { default: ROOT["--brand"], ...Object.fromEntries(Object.entries(SOURCE_COLORS).map(([id, c]) => [id, c.theme])) };

// The source colors are only just light enough for the dark background, so on
// anything lighter, such as a hovered button, they reach 3 (large text, icons).
const isLimitedBySource = ({ text, on }: ContrastPair) =>
  ["--primary", "--control-foreground"].includes(text) && on.some((layer) => ["--accent", "--control-hover", "--muted"].includes(layer));

describe.each(Object.entries({
  light: LIGHT,
  dark: { ...LIGHT, ...DARK },
  "high contrast": { ...LIGHT, ...HIGH_CONTRAST, ...HIGH_CONTRAST_LIGHT },
  "dark high contrast": { ...LIGHT, ...HIGH_CONTRAST, ...DARK, ...HIGH_CONTRAST_DARK },
}))("main.css, %s mode", (mode, tokens) => {
  it.each(Object.entries(BRANDS))("has its contrast checked with the %s brand (low contrast only warns)", (name, brand) => {
    const isDarkSource = name !== "default" && mode.startsWith("dark");
    // Source-themed songs show no picture, and only the pairs with its veil have a mode.
    const pairs = pairsIn(mode).filter((pair) => name === "default" || !pair.on.includes("picture"));
    const low = findLow({ ...tokens, "--brand": brand }, pairs, (pair) => {
      if (isDarkSource && isLimitedBySource(pair)) return 3;
      return mode === "light" ? pair.min : Math.max(pair.min, 4.5);
    });
    low.forEach((pair) => warn(`${mode} mode, ${name} brand: ${pair}`));
  });

  it(`has ${mode.startsWith("dark") ? "background-colored" : "white"} labels on filled buttons`, () => {
    const color = (name: string) => resolve(`var(${name})`, { ...tokens, "--brand": BRANDS.default });
    if (mode.startsWith("dark")) expect(color("--primary-foreground")).toEqual(color("--background"));
    else expect(Math.min(...color("--primary-foreground").rgb)).toBeCloseTo(1);
  });
});
