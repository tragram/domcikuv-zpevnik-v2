/**
 * Light themes to choose from on the colors page. Each one is a set of
 * main.css variables for the light block; pick one, then "copy main.css".
 *
 * Every color is the exact brand color, white, or a lighter, darker or
 * transparent version of its hue, which is never shifted: Dominik does not like
 * other colors with the orange. That also
 * re-themes the song view of an external source (see useSourceTheme). Buttons
 * and toolbars are never near-black: Dominik does not like black with orange.
 * themes.test.ts checks this, the contrast for every source color, and that
 * nothing leaks into the dark and high-contrast themes, which build on the
 * light block.
 */
export type LightTheme = {
  name: string;
  group: "Strong toolbar" | "Light toolbar" | "Tinted page";
  description: string;
  tokens: Record<string, string>;
};

const BRAND = "var(--brand)";
const WHITE = "oklch(1 0 0)";
/** A shade of the brand's own hue. */
const from = (l: number, c: number) => `oklch(from var(--brand) ${l} ${c} h)`;
const brandMix = (percent: number) => `color-mix(in oklab, var(--brand) ${percent}%, transparent)`;
const tint = (percent: number) => `color-mix(in oklab, var(--background) ${percent}%, transparent)`;

export const LIGHT_THEMES: LightTheme[] = [
  {
    name: "Pure orange",
    group: "Strong toolbar",
    description: "Toolbar and active buttons are both the pure orange, everything else is white. White labels on it have low contrast (2.3:1).",
    tokens: {
      "--background": from(0.985, 0.006),
      "--foreground": from(0.32, 0.04),
      "--card": WHITE,
      "--primary": from(0.48, 0.11),
      "--primary-fill": BRAND,
      "--primary-foreground": WHITE,
      "--toolbar": BRAND,
      "--accent": brandMix(20),
      "--muted": from(0.955, 0.01),
      "--muted-foreground": from(0.46, 0.03),
      "--border": BRAND,
      "--status-l": "0.52",
      "--illustration-tint": tint(80),
    },
  },
  {
    name: "Orange and deep",
    group: "Strong toolbar",
    description: "White controls on the orange toolbar; active buttons are a deep, brownish shade with white labels.",
    tokens: {
      "--background": from(0.985, 0.006),
      "--foreground": from(0.32, 0.04),
      "--card": WHITE,
      "--primary": from(0.48, 0.11),
      "--primary-fill": from(0.5, 0.115),
      "--primary-foreground": WHITE,
      "--toolbar": BRAND,
      "--accent": brandMix(20),
      "--muted": from(0.955, 0.01),
      "--muted-foreground": from(0.46, 0.03),
      "--border": BRAND,
      "--status-l": "0.52",
      "--illustration-tint": tint(80),
    },
  },
  {
    name: "Orange and peach",
    group: "Strong toolbar",
    description: "The soft one: active buttons are pale peach on a cream page.",
    tokens: {
      "--background": from(0.97, 0.018),
      "--foreground": from(0.32, 0.04),
      "--card": from(0.992, 0.005),
      "--primary": from(0.47, 0.107),
      "--primary-fill": from(0.87, 0.08),
      "--primary-foreground": from(0.45, 0.103),
      "--toolbar": BRAND,
      "--accent": brandMix(20),
      "--muted": from(0.942, 0.02),
      "--muted-foreground": from(0.46, 0.03),
      "--border": BRAND,
      "--status-l": "0.52",
      "--illustration-tint": tint(82),
    },
  },
  {
    name: "Caramel",
    group: "Strong toolbar",
    description: "The deep shade is the toolbar, on a cream page with pure orange outlines.",
    tokens: {
      "--background": from(0.97, 0.018),
      "--foreground": from(0.32, 0.04),
      "--card": from(0.992, 0.005),
      "--primary": from(0.47, 0.107),
      "--primary-fill": from(0.45, 0.103),
      "--primary-foreground": WHITE,
      "--toolbar": from(0.58, 0.133),
      "--accent": brandMix(20),
      "--muted": from(0.942, 0.02),
      "--muted-foreground": from(0.46, 0.03),
      "--border": BRAND,
      "--status-l": "0.52",
      "--illustration-tint": tint(82),
    },
  },
  {
    name: "Bright buttons",
    group: "Light toolbar",
    description: "Pure orange only where something is active, thin pale outlines. White labels on it have low contrast (2.3:1).",
    tokens: {
      "--background": from(0.985, 0.006),
      "--foreground": from(0.32, 0.04),
      "--card": WHITE,
      "--primary": from(0.48, 0.11),
      "--primary-fill": BRAND,
      "--primary-foreground": WHITE,
      "--toolbar": "var(--glass)",
      "--accent": brandMix(20),
      "--muted": from(0.955, 0.01),
      "--muted-foreground": from(0.46, 0.03),
      "--border": brandMix(45),
      "--status-l": "0.52",
      "--illustration-tint": tint(80),
    },
  },
  {
    name: "Brown on orange",
    group: "Light toolbar",
    description: "Active buttons are pure orange with medium brown labels, so they stay readable. Pale peach toolbar.",
    tokens: {
      "--background": from(0.97, 0.018),
      "--foreground": from(0.32, 0.04),
      "--card": from(0.992, 0.005),
      "--primary": from(0.47, 0.107),
      "--primary-fill": from(0.7493, 0.1723),
      "--primary-foreground": from(0.36, 0.08),
      "--toolbar": from(0.93, 0.045),
      "--accent": brandMix(20),
      "--muted": from(0.942, 0.02),
      "--muted-foreground": from(0.46, 0.03),
      "--border": brandMix(60),
      "--status-l": "0.52",
      "--illustration-tint": tint(82),
    },
  },
  {
    name: "Outlines",
    group: "Light toolbar",
    description: "White everywhere, drawn with pure orange lines. Active buttons are filled with a light tint.",
    tokens: {
      "--background": WHITE,
      "--foreground": from(0.32, 0.04),
      "--card": WHITE,
      "--primary": from(0.48, 0.11),
      "--primary-fill": from(0.9, 0.066),
      "--primary-foreground": from(0.45, 0.103),
      "--toolbar": WHITE,
      "--accent": brandMix(20),
      "--muted": from(0.965, 0.012),
      "--muted-foreground": from(0.46, 0.03),
      "--border": BRAND,
      "--status-l": "0.52",
      "--illustration-tint": tint(80),
    },
  },
  {
    name: "Transparent orange",
    group: "Light toolbar",
    description: "The toolbar is the orange at 40%, on an almost white page. Light and airy.",
    tokens: {
      "--background": from(0.985, 0.006),
      "--foreground": from(0.32, 0.04),
      "--card": WHITE,
      "--primary": from(0.48, 0.11),
      "--primary-fill": from(0.565, 0.129),
      "--primary-foreground": WHITE,
      "--toolbar": brandMix(40),
      "--accent": brandMix(18),
      "--muted": from(0.955, 0.01),
      "--muted-foreground": from(0.46, 0.03),
      "--border": brandMix(60),
      "--status-l": "0.52",
      "--illustration-tint": tint(80),
    },
  },
  {
    name: "Apricot",
    group: "Tinted page",
    description: "The whole page is a tint of the orange, the toolbar a stronger one. Deep active buttons.",
    tokens: {
      "--background": from(0.93, 0.045),
      "--foreground": from(0.32, 0.04),
      "--card": from(0.985, 0.009),
      "--primary": from(0.44, 0.101),
      "--primary-fill": from(0.5, 0.115),
      "--primary-foreground": WHITE,
      "--toolbar": brandMix(65),
      "--accent": brandMix(26),
      "--muted": from(0.945, 0.03),
      "--muted-foreground": from(0.42, 0.045),
      "--border": brandMix(80),
      "--status-l": "0.48",
      "--illustration-tint": tint(74),
    },
  },
  {
    name: "White highlights",
    group: "Tinted page",
    description: "Turned around: page and controls are tints of the orange, and white marks what is active.",
    tokens: {
      "--background": from(0.91, 0.058),
      "--foreground": from(0.3, 0.05),
      "--card": from(0.93, 0.045),
      "--primary": from(0.41, 0.094),
      "--primary-fill": WHITE,
      "--primary-foreground": from(0.45, 0.103),
      "--toolbar": BRAND,
      "--accent": brandMix(22),
      "--muted": from(0.94, 0.035),
      "--muted-foreground": from(0.4, 0.05),
      "--border": BRAND,
      "--status-l": "0.46",
      "--illustration-tint": tint(74),
    },
  },
];
