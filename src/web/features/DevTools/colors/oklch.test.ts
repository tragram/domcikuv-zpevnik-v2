import Color from "colorjs.io";
import { describe, expect, it } from "vitest";
import { SOURCE_COLORS } from "src/lib/songData";
import { baseOf, describeValue, formatHueOffset, formatOklch, hueOffset, isThemeColor, maxChroma, parseOklch, resolveHue, rgbToOklch, splitOpacity, toAbsoluteHue, toRelativeHue, withOpacity } from "./oklch";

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

it("reads and writes hue offsets", () => {
  for (const [h, offset] of [["h", 0], ["calc(h - 12)", -12], ["calc(h + 7.5)", 7.5]] as const) {
    expect(hueOffset(h)).toBe(offset);
    expect(formatHueOffset(offset)).toBe(h);
  }
  expect(hueOffset("153")).toBeUndefined();
});

describe("switching between relative and absolute hue", () => {
  const relative = (raw: string, brandHue: number) => formatOklch(toRelativeHue(parseOklch(raw)!, brandHue));
  const absolute = (raw: string, brandHue: number) => formatOklch(toAbsoluteHue(parseOklch(raw)!, brandHue));

  it("keeps the color", () => {
    expect(relative("oklch(0.5 0.1 153)", 62)).toBe("oklch(from var(--brand) 0.5 0.1 calc(h + 91))");
    expect(relative("oklch(0.5 0.1 62)", 62)).toBe("oklch(from var(--brand) 0.5 0.1 h)");
    expect(absolute("oklch(from var(--brand) 0.5 0.1 calc(h + 91))", 62)).toBe("oklch(0.5 0.1 153)");
  });

  it("goes the short way around the hue circle", () => {
    expect(relative("oklch(0.5 0.1 350)", 20)).toBe("oklch(from var(--brand) 0.5 0.1 calc(h - 30))");
    expect(relative("oklch(0.5 0.1 10)", 350)).toBe("oklch(from var(--brand) 0.5 0.1 calc(h + 20))");
    expect(absolute("oklch(from var(--brand) 0.5 0.1 calc(h - 30))", 20)).toBe("oklch(0.5 0.1 350)");
  });

  it("keeps the dark color as the base", () => {
    const raw = "oklch(from var(--primary) 0.5 0.1 calc(h + 20))";
    expect(baseOf(parseOklch(raw)!)).toBe("--primary");
    expect(formatOklch(parseOklch(raw)!)).toBe(raw);
    expect(relative("oklch(from var(--primary) 0.5 0.1 82)", 62)).toBe(raw);
  });

  it("keeps following the brand's chroma", () => {
    expect(absolute("oklch(from var(--brand) 0.5 c h)", 62)).toBe("oklch(from var(--brand) 0.5 c 62)");
  });
});

describe("RGB to OKLCH", () => {
  const convert = (text: string) => {
    const value = rgbToOklch(text);
    return value && formatOklch(value);
  };

  it("reads hex, rgb() and plain numbers", () => {
    const orange = convert("#f99003");
    expect(parseOklch(orange!)).toBeDefined();
    for (const text of ["#F99003", "f99003", " rgb(249, 144, 3) ", "rgb(249 144 3)", "249, 144, 3", "249 144 3"]) {
      expect(convert(text), text).toBe(orange);
    }
  });

  it("gives the same 8-bit color back", () => {
    for (const hex of ["#f99003", "#3b0e03", "#578dc5", "#ffffff", "#000000", "#808080", "#0000ff"]) {
      expect(new Color(convert(hex)!).to("srgb").coords.map((v) => Math.round((v ?? 0) * 255) + 0), hex)
        .toEqual([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    }
    expect(convert("#808080")).toMatch(/ 0 0\)$/);
  });

  it("leaves everything else alone", () => {
    for (const text of ["", "#ff", "rgb(", "300 0 0", "#f9900380", "oklch(0.5 0.1 62)", "var(--brand)", "red"]) {
      expect(convert(text), text).toBeUndefined();
    }
  });
});

it("keeps four decimals when writing a value back", () => {
  const raw = "oklch(from var(--brand) 0.9238 0.0365 h)";
  expect(formatOklch(parseOklch(raw)!)).toBe(raw);
});

describe("opacity", () => {
  it.each(["var(--brand)", "oklch(from var(--brand) 0.5 0.1 h)", "color-mix(in oklab, var(--brand) 8%, var(--primary))", "#f99003"])("can be put on %s and taken off", (color) => {
    expect(splitOpacity(color)).toEqual({ color, opacity: 100 });
    expect(splitOpacity(withOpacity(color, 40))).toEqual({ color, opacity: 40 });
    expect(withOpacity(color, 100)).toBe(color);
  });

  it("is written the way main.css does it", () => {
    expect(withOpacity("var(--background)", 82)).toBe("color-mix(in oklab, var(--background) 82%, transparent)");
  });

  it("does not hide which theme color it is", () => {
    expect(describeValue("var(--brand)")).toBe("--brand");
    expect(describeValue(withOpacity("var(--brand)", 40))).toBe("--brand at 40%");
    expect(isThemeColor(withOpacity("var(--brand)", 40))).toBe(true);
    expect(isThemeColor("oklch(from var(--brand) 0.5 0.1 h)")).toBe(false);
  });
});
