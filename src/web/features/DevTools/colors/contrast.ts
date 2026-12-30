/**
 * The text/surface pairs of the app, with the contrast they need. The colors
 * page shows the list and contrast.test.ts checks it, for main.css in all
 * modes. A new surface or text color belongs here.
 */
/** sRGB channels from 0 to 1. */
export type Rgba = { rgb: number[]; alpha: number };

/** Stand-ins for a blurred song illustration, by their gray level. */
const PICTURES = { "dark picture": 0.2, picture: 0.5, "light picture": 0.8 };
type Picture = keyof typeof PICTURES;

/** A variable of main.css, also with an opacity: "--success/10". */
type Token = `--${string}`;
export type ContrastPair = {
  text: Token;
  /** From the top one down; the last one is opaque. */
  on: (Token | Picture)[];
  min: number;
  /** The app has this pair only in light or in dark mode. */
  only?: "light" | "dark";
};

const TEXT = 4.5;
const PAGE = ["--background"] as const;
const CARD = ["--card", "--background"] as const;
const STATUSES = ["--success", "--warning", "--info", "--destructive"] as const;

/** What the veil over the picture behind a song is made of (BackgroundImage.tsx). */
const VEILS = { light: "--card/88", dark: "--background/70" } as const;

const pairs = (texts: Token[], surfaces: (readonly ContrastPair["on"][number][])[], min = TEXT): ContrastPair[] =>
  surfaces.flatMap((on) => texts.map((text) => ({ text, on: [...on], min })));

const PAIRS: ContrastPair[] = [
  // Main text gets more than the minimum: songs are read from a distance.
  ...pairs(["--foreground"], [PAGE, CARD, ["--muted"]], 7),
  ...pairs(["--muted-foreground", "--primary"], [PAGE, CARD, ["--muted"]]),
  ...pairs(["--accent-foreground"], [["--accent", ...PAGE], ["--accent", ...CARD]], 7),
  ...pairs(["--muted-foreground", "--primary"], [["--accent", ...PAGE], ["--accent", ...CARD]]),
  ...pairs(["--secondary-foreground"], [["--secondary", ...PAGE], ["--secondary", ...CARD]]),
  ...pairs(["--primary-foreground"], [["--primary"]]),
  // Toggles that are on; in high contrast they look like main buttons.
  ...pairs(["--foreground"], [["--brand"]]).map((pair) => ({ ...pair, only: "light" as const })),
  ...pairs(["--background"], [["--brand"]]).map((pair) => ({ ...pair, only: "dark" as const })),
  ...pairs(
    ["--control-foreground"],
    [
      ["--control", "--toolbar", ...PAGE],
      // Over the rows that scroll under the bar.
      ["--control", "--toolbar", "--panel", "light picture"],
      ["--control", ...PAGE],
      ["--control-hover", "--toolbar", ...PAGE],
    ],
  ),
  ...pairs(["--foreground", "--muted-foreground"], [
    ["--panel", "dark picture"],
    ["--panel", "light picture"],
  ]),
  ...(["light", "dark"] as const).flatMap((only) => [
    ...pairs(["--foreground", "--muted-foreground", "--primary"], [[VEILS[only], "picture"], ["--panel", VEILS[only], "picture"]]),
    ...pairs(["--control-foreground"], [["--control", "--toolbar", VEILS[only], "picture"]]),
  ].map((pair) => ({ ...pair, only }))),
  ...pairs(["--overlay-foreground"], [["--overlay", "light picture"]]),
  ...STATUSES.flatMap((status) => pairs([status], [PAGE, CARD, [`${status}/10`, ...CARD]])),
  ...pairs(["--destructive-foreground"], [["--destructive"]]),
];

/** The pairs that a mode shows. High contrast has no pictures. */
export const pairsIn = (mode: string) =>
  PAIRS.filter(({ on, only }) =>
    (!only || (only === "dark") === mode.startsWith("dark")) &&
    !(mode.includes("high") && (on[on.length - 1] in PICTURES || on[0] === "--brand")));

const over = (top: Rgba, bottom: number[]) => top.rgb.map((v, i) => v * top.alpha + bottom[i] * (1 - top.alpha));

// By hand, because the color picker needs hundreds of them at once.
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: number[]) => 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

/** The WCAG contrast of a text on layers, listed from the top, put on each other and on a white screen. */
export function layeredContrast(text: Rgba, layers: Rgba[]): number {
  const surface = layers.reduceRight<number[]>((below, layer) => over(layer, below), [1, 1, 1]);
  const [dark, light] = [luminance(over(text, surface)), luminance(surface)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

/** The WCAG contrast of a pair, with the transparent layers put on each other. */
export const pairContrast = ({ text, on }: ContrastPair, get: (token: string) => Rgba): number =>
  layeredContrast(get(text), on.map((layer) => {
    if (layer in PICTURES) return { rgb: Array<number>(3).fill(PICTURES[layer as Picture]), alpha: 1 };
    const [token, opacity] = layer.split("/");
    const { rgb, alpha } = get(token);
    return { rgb, alpha: opacity ? (alpha * +opacity) / 100 : alpha };
  }));

/** "--primary on --control, --toolbar, --background" */
export const describePair = ({ text, on }: ContrastPair) => `${text} on ${on.join(", ")}`;

/** The layers as a CSS background, to show a sample of the pair. */
export const surfaceCss = (on: ContrastPair["on"]) =>
  on
    .map((layer) => {
      if (layer in PICTURES) return `rgb(${`${PICTURES[layer as Picture] * 100}% `.repeat(3).trim()})`;
      const [token, opacity] = layer.split("/");
      return opacity ? `color-mix(in oklab, var(${token}) ${opacity}%, transparent)` : `var(${token})`;
    })
    .map((color) => `linear-gradient(${color}, ${color})`)
    .join(", ");
