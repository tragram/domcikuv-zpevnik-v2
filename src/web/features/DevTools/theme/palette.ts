/** The colors to choose from: everything the theme has, shades of its two base colors, and others to try. */
import { formatHueOffset, maxChroma, splitOpacity, turnBetween, withOpacity, wrapHue } from "../colors/oklch";
import { baseHue, toFixedColor, type Hues } from "./paint";
import { colorNames, dependents, partnerOf, type Values } from "./tokens";

type Swatch = { label: string; value: string };
export type SwatchGroup = {
  id: string;
  title: string;
  swatches: Swatch[];
  /** Swatches in a row; the others show each color once and flow freely. */
  columns?: number;
};
export type LayerKind = "text" | "fill" | "border";

/** Lightness, and the chroma of the soft and of the strong shade. */
const SHADES: [l: number, soft: number, strong: number][] = [
  [0.985, 0.006, 0.012],
  [0.96, 0.014, 0.03],
  [0.93, 0.02, 0.05],
  [0.88, 0.026, 0.08],
  [0.8, 0.03, 0.13],
  [0.7, 0.032, 0.16],
  [0.6, 0.034, 0.16],
  [0.5, 0.034, 0.14],
  [0.4, 0.032, 0.12],
  [0.32, 0.03, 0.095],
  [0.25, 0.026, 0.075],
  [0.19, 0.022, 0.055],
  [0.14, 0.016, 0.04],
];
/** Lightness and chroma of the rows with all hues. */
const HUE_ROWS: [l: number, c: number][] = [[0.93, 0.05], [0.78, 0.13], [0.55, 0.14], [0.3, 0.075]];
const HUE_TURNS = Array.from({ length: 12 }, (_, i) => i * 30);
const GRAYS = [100, 97, 93, 88, 78, 67, 55, 43, 32, 22, 15, 8, 0];

const percent = (l: number) => `${+(l * 100).toFixed(1)}%`;
const fitting = (l: number, c: number, hue: number) => Math.min(c, Math.floor(maxChroma(l, hue) * 1000) / 1000);

const shades = (base: string, hue: number): Swatch[] =>
  (["soft", "strong"] as const).flatMap((look) =>
    SHADES.map(([l, soft, strong]) => ({
      label: `${look}, ${percent(l)} light`,
      value: `oklch(from var(${base}) ${l} ${fitting(l, look === "soft" ? soft : strong, hue)} h)`,
    })),
  );

const otherHues = (hues: Hues, isRelative: boolean): Swatch[] =>
  HUE_ROWS.flatMap(([l, c]) =>
    HUE_TURNS.map((turn) => {
      const hue = wrapHue(hues.brand + turn);
      const offset = turnBetween(0, turn);
      return {
        label: `${turn === 0 ? "the brand's hue" : turn === 180 ? "the opposite hue" : `hue ${offset > 0 ? "+" : "−"}${Math.abs(offset)}°`}, ${percent(l)} light`,
        value: isRelative
          ? `oklch(from var(--brand) ${l} ${fitting(l, c, hue)} ${formatHueOffset(offset)})`
          : `oklch(${l} ${fitting(l, c, hue)} ${+hue.toFixed(1)})`,
      };
    }),
  );

type PaletteOptions = {
  hues: Hues;
  /** Colors kept by the user. */
  own: string[];
  /** The variable that gets the color: it cannot point to itself in circles. Left out for a single element. */
  token?: string;
};

/** The base colors that a variable may be derived from. */
export function usableBases(values: Values, token?: string): string[] {
  const circular = new Set(token ? [token, ...dependents(values, token)] : []);
  return ["--brand", partnerOf(values)].filter((name): name is string => !!name && name in values && !circular.has(name));
}

export function buildPalette(values: Values, { hues, own, token }: PaletteOptions): SwatchGroup[] {
  const circular = new Set(token ? [token, ...dependents(values, token)] : []);
  const bases = usableBases(values, token);
  const canFollowBrand = bases.includes("--brand");
  const ownSwatches = own.map((value) => {
    const { color, opacity } = splitOpacity(value);
    return { label: "my color", value: canFollowBrand ? value : withOpacity(toFixedColor(color, hues), opacity) };
  });
  return [
    { id: "own", title: "My colors", swatches: ownSwatches },
    {
      id: "theme",
      title: "Theme colors",
      swatches: colorNames(values).filter((name) => !circular.has(name)).map((name) => ({ label: name, value: `var(${name})` })),
    },
    ...bases.map((base) => ({
      id: base,
      title: base === "--brand" ? "Brand, soft and strong" : "The color that goes with it, soft and strong",
      swatches: shades(base, baseHue(hues, base)),
      columns: SHADES.length,
    })),
    { id: "hues", title: "Other hues", swatches: otherHues(hues, canFollowBrand), columns: HUE_TURNS.length },
    { id: "gray", title: "Gray", swatches: GRAYS.map((l) => ({ label: `gray ${l}%`, value: `hsl(0 0% ${l}%)` })), columns: GRAYS.length },
  ];
}
