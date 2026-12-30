import Color from "colorjs.io";
import { readFileSync } from "node:fs";
import { patchCss, THEME_BLOCK } from "src/lib/contracts/theme-css";
import { describe, expect, it } from "vitest";
import { formatOklch, parseOklch, splitOpacity } from "../colors/oklch";
import { hueOf, toOwnColor, toPaint, turnTo, type Paint } from "./paint";
import { buildPalette, usableBases } from "./palette";
import { dependents, dropSaved, editedTokens, followsBrand, noOverrides, rawTokens, ROLES, colorNames, toCssEdits, type Blocks, type ThemeEdits } from "./tokens";

const blocks: Blocks = {
  [THEME_BLOCK.root]: { "--brand": "oklch(0.77 0.15 66)" },
  [THEME_BLOCK.light]: {
    "--primary": "oklch(from var(--brand) 0.27 0.06 h)",
    "--background": "white",
    "--foreground": "var(--primary)",
    "--control": "var(--background)",
    "--control-foreground": "var(--foreground)",
    "--status-l": "0.5",
  },
  [THEME_BLOCK.dark]: { "--primary": "var(--brand)", "--background": "oklch(from var(--brand) 0.18 0.05 h)", "--foreground": "white" },
};
const edit = (light: Record<string, string>, dark: Record<string, string> = {}, brand: string | null = null): ThemeEdits =>
  ({ brand, overrides: { ...noOverrides(), light, dark } });

describe("saving edits", () => {
  it("keeps dark mode as it is when it shares the edited variable with light mode", () => {
    expect(toCssEdits(blocks, edit({ "--control": "red" }))).toEqual([
      { block: THEME_BLOCK.dark, name: "--control", value: "var(--background)" },
      { block: THEME_BLOCK.light, name: "--control", value: "red" },
    ]);
  });

  it("leaves dark mode alone when it has its own value or its own edit", () => {
    expect(toCssEdits(blocks, edit({ "--background": "red" }))).toEqual([{ block: THEME_BLOCK.light, name: "--background", value: "red" }]);
    expect(toCssEdits(blocks, edit({ "--control": "red" }, { "--control": "blue" }))).toEqual([
      { block: THEME_BLOCK.light, name: "--control", value: "red" },
      { block: THEME_BLOCK.dark, name: "--control", value: "blue" },
    ]);
  });

  it("saves what was on the screen, in every mode of the real main.css", () => {
    const css = readFileSync("src/web/main.css", "utf8");
    const saved = patchCss(css, toCssEdits(blocks, edit({ "--control": "red" }, {}, "oklch(0.7 0.1 50)")));
    expect(saved).toContain("--brand: oklch(0.7 0.1 50);");
    expect(saved).toContain("--control: red;");
    expect(saved).toContain("--control: var(--background);");
  });

  it("forgets edits that are in main.css by now", () => {
    const { overrides } = edit({ "--background": "white", "--control": "red" });
    expect(dropSaved(blocks, overrides).light).toEqual({ "--control": "red" });
  });
});

it("finds everything that follows a variable", () => {
  const light = rawTokens(blocks, "light");
  expect(dependents(light, "--foreground")).toEqual(["--control-foreground"]);
  expect(dependents(light, "--primary")).toEqual(["--foreground", "--control-foreground"]);
  expect(dependents(editedTokens(blocks, edit({ "--foreground": "black" }), "light"), "--primary")).toEqual([]);
});

describe("palette", () => {
  const own = ["color-mix(in oklab, oklch(from var(--brand) 0.5 0.1 calc(h + 100)) 40%, transparent)"];
  const palette = (token?: string) => buildPalette(rawTokens(blocks, "light"), { hues: { brand: 66, partner: 66 }, own, token });
  const values = (token?: string) => palette(token).flatMap((group) => group.swatches.map((s) => s.value));

  it("never offers a color that depends on the variable itself", () => {
    expect(values("--foreground")).not.toContain("var(--foreground)");
    expect(values("--foreground")).not.toContain("var(--control-foreground)");
    expect(values("--foreground")).toContain("var(--background)");
    expect(values("--primary").some((value) => value.includes("--primary"))).toBe(false);
    expect(values("--brand").some((value) => value.includes("var(--brand"))).toBe(false);
  });

  it("offers everything for a single element, which nothing depends on", () => {
    expect(values()).toEqual(expect.arrayContaining(["var(--brand)", "var(--foreground)", "var(--control-foreground)"]));
  });

  it("offers own colors for the brand too, without a reference to it", () => {
    expect(values("--control")).toContain(own[0]);
    expect(values("--brand")).toContain("color-mix(in oklab, oklch(0.5 0.1 166) 40%, transparent)");
  });

  it.each(["--control", "--brand"])("writes shades for %s that the picker can read and the screen can show", (token) => {
    const shades = palette(token).filter(({ id }) => /^--|hues/.test(id)).flatMap((group) => group.swatches);
    expect(shades).toHaveLength(token === "--brand" ? 48 : 100);
    for (const { value } of shades) {
      const paint = parseOklch(value) as Paint;
      expect(new Color("oklch", [paint.l, paint.c, hueOf(paint, { brand: 66, partner: 66 })]).inGamut("srgb"), value).toBe(true);
    }
  });
});

describe("color picker", () => {
  const hues = { brand: 66, partner: 200 };
  const bound = { hues, bases: ["--brand", "--primary"], followsBrand: true };

  it("moves a color as it is written, without its opacity", () => {
    const { color, opacity } = splitOpacity("color-mix(in oklab, oklch(from var(--brand) 0.93 0.05 calc(h - 30)) 82%, transparent)");
    expect(opacity).toBe(82);
    expect(formatOklch(toPaint(color, [0, 0, 0, 255], bound))).toBe("oklch(from var(--brand) 0.93 0.05 calc(h - 30))");
  });

  it("keeps the tie to the brand of a color that has one", () => {
    // Orange, close to the hue of the brand, and a green with none of the two hues.
    expect(formatOklch(toPaint("var(--x)", [249, 144, 3, 255], bound))).toMatch(/^oklch\(from var\(--brand\) \S+ \S+ (h|calc\(h [+-] \d(\.\d)?\))\)$/);
    expect(formatOklch(toPaint("var(--x)", [40, 160, 60, 255], bound))).toMatch(/^oklch\(from var\(--brand\) \S+ \S+ calc\(h \+ [\d.]+\)\)$/);
    expect(toPaint("var(--x)", [0, 128, 128, 255], { ...bound, hues: { brand: 66, partner: 194.8 } })).toMatchObject({ from: "from var(--primary) ", h: "h" });
  });

  it("leaves a color alone that has none, except gray, which gets the brand's hue", () => {
    expect(toPaint("green", [0, 128, 0, 255], { ...bound, followsBrand: false }).from).toBe("");
    expect(toPaint("gray", [128, 128, 128, 255], { ...bound, followsBrand: false })).toMatchObject({ from: "from var(--brand) ", c: 0, h: "h" });
    expect(toPaint("gray", [128, 128, 128, 255], { ...bound, bases: [] }).from).toBe("");
  });

  it("turns the hue the way it is written", () => {
    const at = (value: string, degrees: number) => formatOklch(turnTo(parseOklch(value) as Paint, degrees, hues));
    expect(at("oklch(0.5 0.1 20)", 300)).toBe("oklch(0.5 0.1 300)");
    expect(at("oklch(from var(--brand) 0.5 0.1 h)", 36)).toBe("oklch(from var(--brand) 0.5 0.1 calc(h - 30))");
    expect(at("oklch(from var(--primary) 0.5 0.1 h)", 10)).toBe("oklch(from var(--primary) 0.5 0.1 calc(h + 170))");
  });

  it("keeps own colors the same in light and dark mode, where --primary differs", () => {
    const paint = parseOklch("oklch(from var(--primary) 0.5 0.1 calc(h + 10))") as Paint;
    expect(toOwnColor(paint, 40, hues)).toBe("color-mix(in oklab, oklch(from var(--brand) 0.5 0.1 calc(h + 144)) 40%, transparent)");
  });

  it("knows what follows the brand", () => {
    const light = rawTokens(blocks, "light");
    expect(followsBrand(light, "color-mix(in oklab, var(--foreground) 40%, transparent)")).toBe(true);
    expect(followsBrand(light, "var(--background)")).toBe(false);
    expect(usableBases(light, "--brand")).toEqual([]);
    expect(usableBases(light, "--primary")).toEqual(["--brand"]);
    expect(usableBases(light)).toEqual(["--brand", "--primary"]);
    // The brand is the --primary of dark mode.
    expect(usableBases(rawTokens(blocks, "dark"))).toEqual(["--brand"]);
  });
});

it("describes every color of main.css", () => {
  const css = readFileSync("src/web/main.css", "utf8").replace(/@theme[\s\S]*?\n}/g, "");
  const names = [...css.matchAll(/^\s*(--[\w-]+):/gm)].map((m) => m[1]);
  expect(colorNames(Object.fromEntries(names.map((name) => [name, ""]))).filter((name) => !(name in ROLES))).toEqual([]);
});
