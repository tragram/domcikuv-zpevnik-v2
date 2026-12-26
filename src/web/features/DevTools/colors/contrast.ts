/**
 * The text/surface pairs of the app, with the contrast they need. The colors
 * page shows the list and contrast.test.ts checks it, for main.css in all
 * modes. A new surface or text color belongs here.
 */
import Color from "colorjs.io";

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
};

const TEXT = 4.5;
const PAGE = ["--background"] as const;
const CARD = ["--card", "--background"] as const;
const TINTED_PICTURE = ["--illustration-tint", "picture"] as const;
const PANEL = ["--panel", ...TINTED_PICTURE] as const;
const STATUSES = ["--success", "--warning", "--info", "--destructive"] as const;

const pairs = (texts: Token[], surfaces: (readonly ContrastPair["on"][number][])[], min = TEXT): ContrastPair[] =>
  surfaces.flatMap((on) => texts.map((text) => ({ text, on: [...on], min })));

export const PAIRS: ContrastPair[] = [
  // Main text gets more than the minimum: songs are read from a distance.
  ...pairs(["--foreground"], [PAGE, CARD, ["--muted"]], 7),
  ...pairs(["--muted-foreground", "--primary"], [PAGE, CARD, ["--muted"]]),
  ...pairs(["--accent-foreground"], [["--accent", ...PAGE], ["--accent", ...CARD]], 7),
  ...pairs(["--muted-foreground", "--primary"], [["--accent", ...PAGE], ["--accent", ...CARD]]),
  ...pairs(["--secondary-foreground"], [["--secondary", ...PAGE], ["--secondary", ...CARD]]),
  // Bold labels and icons. In light mode 4.5 with white would turn the orange
  // brown; the other modes have to reach it (contrast.test.ts).
  ...pairs(["--primary-foreground"], [["--primary-fill"]], 3),
  ...pairs(
    ["--control-foreground"],
    [
      ["--control", "--toolbar", ...PAGE],
      ["--control", "--toolbar", "--illustration-tint", "picture"],
      ["--control", ...PAGE],
      // Buttons in a selected row.
      ["--control", "--accent", ...CARD],
      ["--control-hover"],
    ],
  ),
  ...pairs(["--foreground", "--muted-foreground"], [
    ["--panel", "dark picture"],
    ["--panel", "light picture"],
  ]),
  ...pairs(["--foreground", "--muted-foreground", "--primary"], [TINTED_PICTURE]),
  ...pairs(["--foreground", "--muted-foreground", "--primary"], [PANEL]),
  ...pairs(["--overlay-foreground"], [["--overlay", "light picture"]]),
  ...STATUSES.flatMap((status) => pairs([status], [PAGE, CARD, [`${status}/10`, ...CARD]])),
  ...pairs(["--destructive-foreground"], [["--destructive"]]),
];

const over = (top: Rgba, bottom: number[]) => top.rgb.map((v, i) => v * top.alpha + bottom[i] * (1 - top.alpha));
const toColor = (rgb: number[]) => new Color("srgb", [rgb[0], rgb[1], rgb[2]]);

/** The WCAG contrast of a pair, with the transparent layers put on each other. */
export function pairContrast({ text, on }: ContrastPair, get: (token: string) => Rgba): number {
  const surface = on.reduceRight<number[]>((below, layer) => {
    if (layer in PICTURES) return Array<number>(3).fill(PICTURES[layer as Picture]);
    const [token, opacity] = layer.split("/");
    const { rgb, alpha } = get(token);
    return over({ rgb, alpha: opacity ? (alpha * +opacity) / 100 : alpha }, below);
  }, [0, 0, 0]);
  return toColor(over(get(text), surface)).contrastWCAG21(toColor(surface));
}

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
