import Color from "colorjs.io";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SOURCE_COLORS } from "src/lib/songData";
import { parseOklch, resolveHue } from "./oklch";
import { LIGHT_THEMES } from "./themes";

type Rgba = { rgb: number[]; alpha: number };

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

/** Resolves the few forms of color value that main.css and the themes use. */
function resolve(value: string, tokens: Record<string, string>): Rgba {
  const alias = value.match(/^var\((--[\w-]+)\)$/);
  if (alias) return resolve(tokens[alias[1]], tokens);
  const mix = value.match(/^color-mix\(in oklab, var\((--[\w-]+)\) (\d+)%, transparent\)$/);
  if (mix) return { ...resolve(tokens[mix[1]], tokens), alpha: +mix[2] / 100 };
  const plain = value
    .replace(/calc\(var\(--status-c\) \* ([\d.]+)\)/, (_, k: string) => String(+tokens["--status-c"] * +k))
    .replace(/var\((--status-[lc])\)/g, (_, name: string) => tokens[name]);
  const parsed = parseOklch(plain);
  if (!parsed) throw new Error(`cannot resolve ${value}`);
  const brandHue = +parseOklch(tokens["--brand"])!.h;
  const color = new Color("oklch", [parsed.l, parsed.c as number, resolveHue(parsed.h, brandHue)]);
  // Browsers clip the channels of colors outside sRGB.
  return { rgb: color.to("srgb").coords.map((v) => Math.min(1, Math.max(0, v ?? 0))), alpha: 1 };
}

const over = (top: Rgba, bottom: number[]) => top.rgb.map((v, i) => v * top.alpha + bottom[i] * (1 - top.alpha));
const contrast = (a: number[], b: number[]) =>
  new Color("srgb", a as [number, number, number]).contrastWCAG21(new Color("srgb", b as [number, number, number]));

// White on the pure orange; the descriptions of these themes say so.
const LOW_CONTRAST_LABELS = ["Pure orange", "Bright buttons"];

const BRANDS = { default: ROOT["--brand"], ...Object.fromEntries(Object.entries(SOURCE_COLORS).map(([id, c]) => [id, c.theme])) };

describe.each(LIGHT_THEMES)("light theme $name", ({ name, tokens: theme }) => {
  it("uses only the brand color and its hue", () => {
    const values = Object.values(theme);
    expect(values.some((value) => /^var\(--brand\)$|var\(--brand\) \d+%/.test(value))).toBe(true);
    expect(values.filter((value) => value.includes("calc("))).toEqual([]);
    const others = values.filter((value) => value.startsWith("oklch(") && !value.includes("from var(--brand)"));
    expect(others.filter((value) => value !== "oklch(1 0 0)")).toEqual([]);
  });

  it("has no near-black next to the orange", () => {
    for (const token of ["--primary-fill", "--primary-foreground", "--toolbar", "--primary"]) {
      expect(parseOklch(theme[token])?.l ?? 1, token).toBeGreaterThanOrEqual(0.36);
    }
    expect(parseOklch(theme["--foreground"])!.l).toBeGreaterThanOrEqual(0.3);
  });

  it.each(Object.entries(BRANDS))("is readable with the %s brand", (_, brand) => {
    const tokens = { ...LIGHT, ...theme, "--brand": brand };
    const get = (name: string) => resolve(`var(${name})`, tokens);
    const page = get("--background").rgb;
    const card = over(get("--card"), page);
    const surfaces: Record<string, number[]> = {
      background: page,
      card,
      muted: get("--muted").rgb,
      "accent on background": over(get("--accent"), page),
      "accent on card": over(get("--accent"), card),
    };
    const low: string[] = [];
    const check = (text: string, on: string, surface: number[], min: number) => {
      const ratio = contrast(over(get(text), surface), surface);
      if (ratio < min) low.push(`${text} on ${on}: ${ratio.toFixed(2)} < ${min}`);
    };
    for (const [on, surface] of Object.entries(surfaces)) {
      check("--foreground", on, surface, 7);
      check("--muted-foreground", on, surface, 4.5);
      check("--primary", on, surface, 4.5);
    }
    check("--primary-foreground", "primary-fill", get("--primary-fill").rgb, LOW_CONTRAST_LABELS.includes(name) ? 2.3 : 4.5);
    // Controls (90% card, see --color-control-surface) on the toolbar.
    const toolbar = over(get("--toolbar"), page);
    check("--primary", "toolbar control", over({ ...get("--card"), alpha: 0.9 }, toolbar), 4.5);
    for (const status of ["--success", "--warning", "--info", "--destructive"]) {
      check(status, "background", page, 4.5);
      check(status, "card", card, 4.5);
    }
    // The song view: chords over a mid-gray illustration under the tint.
    check("--primary", "tinted illustration", over(get("--illustration-tint"), [0.5, 0.5, 0.5]), 4.5);
    expect(low).toEqual([]);
  });

  it("fits sRGB with the default brand", () => {
    const outside = Object.entries(theme).filter(([, value]) => {
      const parsed = parseOklch(value);
      if (!parsed) return false;
      const hue = resolveHue(parsed.h, +parseOklch(ROOT["--brand"])!.h);
      return !new Color("oklch", [parsed.l, parsed.c as number, hue]).inGamut("srgb", { epsilon: 0.5 / 255 });
    });
    expect(outside).toEqual([]);
  });

  // The light block also applies in the other modes: what a theme sets there
  // has to be declared again by the blocks of those modes.
  it("changes only the light mode", () => {
    const dark = block(".dark,\n.dark body");
    const highContrast = {
      ...block(".high-contrast,\n.high-contrast body"),
      ...block(".high-contrast:not(.dark),\n.high-contrast:not(.dark) body"),
    };
    const names = Object.keys(theme);
    expect(names.filter((token) => !(token in dark))).toEqual([]);
    // Built from the background, and high contrast shows no illustration.
    expect(names.filter((token) => !(token in highContrast))).toEqual(["--illustration-tint"]);
  });
});
