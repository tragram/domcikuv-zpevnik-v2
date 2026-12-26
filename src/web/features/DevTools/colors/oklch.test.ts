import Color from "colorjs.io";
import { describe, expect, it } from "vitest";
import { SOURCE_COLORS } from "src/lib/songData";
import { formatOklch, maxChroma, parseOklch, resolveHue } from "./oklch";

const inSrgb = (l: number, c: number, h: number) => new Color("oklch", [l, c, h]).inGamut("srgb");

describe("sRGB limit", () => {
  it("fits every source theme", () => {
    for (const { theme } of Object.values(SOURCE_COLORS)) {
      const { l, c, h } = parseOklch(theme)!;
      expect(inSrgb(l, c as number, +h), theme).toBe(true);
    }
  });

  it("allows black and white no chroma", () => {
    expect(maxChroma(0, 62)).toBeCloseTo(0, 2);
    expect(maxChroma(1, 62)).toBe(0);
  });

  it("finds the highest chroma that fits", () => {
    expect(maxChroma(0.62796, 29.234)).toBeCloseTo(0.2577, 3);
    for (const [l, h] of [[0.98, 62], [0.72, 50], [0.2, 250], [0.5, 390]]) {
      const c = maxChroma(l, h);
      expect(inSrgb(l, c, h)).toBe(true);
      expect(inSrgb(l, c + 0.001, h)).toBe(false);
    }
  });
});

it("resolves hues relative to the brand", () => {
  expect(resolveHue("h", 62)).toBe(62);
  expect(resolveHue("calc(h - 12)", 62)).toBe(50);
  expect(resolveHue("calc(h + 12)", 62)).toBe(74);
  expect(resolveHue("153", 62)).toBe(153);
});

it("keeps four decimals when writing a value back", () => {
  const raw = "oklch(from var(--brand) 0.9238 0.0365 h)";
  expect(formatOklch(parseOklch(raw)!)).toBe(raw);
});
