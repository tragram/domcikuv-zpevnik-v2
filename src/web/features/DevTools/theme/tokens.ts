/** The theme variables of main.css: their values per mode, what depends on what, and how edits are saved. */
import { THEME_BLOCK as BLOCK, type CssEdit } from "src/lib/contracts/theme-css";

export type Mode = "light" | "dark" | "high-contrast" | "dark high-contrast";
export const MODES: Mode[] = ["light", "dark", "high-contrast", "dark high-contrast"];

// Theme blocks in main.css, in cascade order, per mode.
const MODE_BLOCKS: Record<Mode, string[]> = {
  light: [BLOCK.root, BLOCK.light],
  dark: [BLOCK.root, BLOCK.light, BLOCK.dark],
  "high-contrast": [BLOCK.root, BLOCK.light, BLOCK.hc, BLOCK.hcLight],
  "dark high-contrast": [BLOCK.root, BLOCK.light, BLOCK.hc, BLOCK.dark, BLOCK.hcDark],
};
// The block an edit made in a mode is written into.
const OWN_BLOCK: Record<Mode, string> = {
  light: BLOCK.light,
  dark: BLOCK.dark,
  "high-contrast": BLOCK.hcLight,
  "dark high-contrast": BLOCK.hcDark,
};

/** Non-colour variables: shown as plain numeric parameters. */
export const PARAMS = ["--status-l", "--status-c"];
const IGNORED = ["--radius"];

export type Values = Record<string, string>;
/** Declarations of each theme block, by its selector. */
export type Blocks = Record<string, Values>;
export type Overrides = Record<Mode, Values>;
export type ThemeEdits = { brand: string | null; overrides: Overrides };
export const noOverrides = (): Overrides => ({ light: {}, dark: {}, "high-contrast": {}, "dark high-contrast": {} });

const norm = (selector: string) => selector.replace(/\s*,\s*/g, ",").replace(/\s+/g, " ").trim();

/** Raw custom-property declarations of every theme block, from the loaded stylesheets. */
export function readThemeBlocks(): Blocks {
  const blocks: Blocks = {};
  const wanted = new Set<string>(Object.values(BLOCK));
  const collect = (block: Values, style: CSSStyleDeclaration) => {
    for (const name of Array.from(style)) {
      if (name.startsWith("--")) block[name] = style.getPropertyValue(name).trim();
    }
  };
  // In dev, Tailwind keeps color-mix() fallbacks as @supports blocks nested
  // inside the rule; the browser then moves every declaration after the first
  // nested block into child "nested declarations" rules. Walk them in order.
  const collectNested = (block: Values, rules: CSSRuleList) => {
    for (const child of Array.from(rules)) {
      if (child instanceof CSSStyleRule) continue;
      if ("style" in child) collect(block, (child as CSSRule & { style: CSSStyleDeclaration }).style);
      else if ("cssRules" in child) collectNested(block, (child as CSSGroupingRule).cssRules);
    }
  };
  const visit = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule && wanted.has(norm(rule.selectorText))) {
        const block = (blocks[norm(rule.selectorText)] ??= {});
        collect(block, rule.style);
        collectNested(block, rule.cssRules);
      } else if ("cssRules" in rule) {
        // @layer / @supports / @media: later rules win, as in the cascade.
        visit((rule as CSSGroupingRule).cssRules);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      visit(sheet.cssRules);
    } catch {
      // Cross-origin stylesheet: not ours.
    }
  }
  return blocks;
}

/** Effective raw value of every variable in a mode, as in main.css (later blocks win). */
export const rawTokens = (blocks: Blocks, mode: Mode): Values =>
  Object.assign({}, ...MODE_BLOCKS[mode].map((selector) => blocks[selector]));

/** The same with the edits applied. */
export const editedTokens = (blocks: Blocks, { brand, overrides }: ThemeEdits, mode: Mode): Values => ({
  ...rawTokens(blocks, mode),
  ...overrides[mode],
  ...(brand ? { "--brand": brand } : {}),
});

export const colorNames = (values: Values) =>
  Object.keys(values).filter((name) => !PARAMS.includes(name) && !IGNORED.includes(name));

/** The variables whose value is derived from `name`, directly or through others. */
export function dependents(values: Values, name: string): string[] {
  const found = new Set<string>();
  const visit = (current: string) => {
    for (const [other, value] of Object.entries(values)) {
      if (found.has(other) || !new RegExp(`var\\(${current}\\)`).test(value)) continue;
      found.add(other);
      visit(other);
    }
  };
  visit(name);
  return [...found];
}

/** If a CSS color changes with the brand, directly or through variables. */
export function followsBrand(values: Values, css: string): boolean {
  const following = new Set(["--brand", ...dependents(values, "--brand")]);
  return [...css.matchAll(/var\((--[\w-]+)\)/g)].some(([, name]) => following.has(name));
}

/** Overrides without those that say what main.css says anyway. */
export function dropSaved(blocks: Blocks, overrides: Overrides): Overrides {
  const left = noOverrides();
  for (const mode of MODES) {
    const saved = rawTokens(blocks, mode);
    left[mode] = Object.fromEntries(Object.entries(overrides[mode]).filter(([name, value]) => value !== saved[name]));
  }
  return left;
}

/**
 * The declarations to write into main.css. Dark mode takes whatever its block
 * does not declare from the light one, so a light edit of such a variable
 * would change dark mode too: its old value is then written into the dark
 * block. High contrast is meant to follow the normal modes, so it does.
 */
export function toCssEdits(blocks: Blocks, { brand, overrides }: ThemeEdits): CssEdit[] {
  const edits: CssEdit[] = [];
  if (brand && brand !== blocks[BLOCK.root]?.["--brand"]) edits.push({ block: BLOCK.root, name: "--brand", value: brand });
  const dark = rawTokens(blocks, "dark");
  for (const name of Object.keys(overrides.light)) {
    const isShared = !(name in (blocks[BLOCK.dark] ?? {})) && !(name in overrides.dark);
    if (isShared && dark[name]) edits.push({ block: BLOCK.dark, name, value: dark[name] });
  }
  for (const mode of MODES) {
    for (const [name, value] of Object.entries(overrides[mode])) edits.push({ block: OWN_BLOCK[mode], name, value });
  }
  return edits;
}

/** The second color of the light theme. Dark mode has only the brand. */
export const partnerOf = (values: Values) => (values["--primary"] === "var(--brand)" ? undefined : "--primary");
/** So much follows these that a change of one is a change of the whole theme. */
export const isBaseColor = (name: string, values: Values) => name === "--brand" || name === partnerOf(values);

/** What each variable is for, in the words of someone looking at the app. */
export const ROLES: Record<string, string> = {
  "--brand": "The brand color",
  "--background": "The page",
  "--foreground": "Main text",
  "--card": "Cards, boxes and fields",
  "--card-foreground": "Text on cards",
  "--popover": "Menus and popups",
  "--popover-foreground": "Text in menus and popups",
  "--primary": "Chords, icons, links, main buttons and thick frames",
  "--primary-foreground": "Labels on main buttons",
  "--accent": "Hovered or selected rows and items",
  "--accent-foreground": "Text of hovered or selected items",
  "--secondary": "Badges and other quiet surfaces",
  "--secondary-foreground": "Text on badges",
  "--muted": "Quiet areas, such as table headers",
  "--muted-foreground": "Less important text",
  "--control": "Buttons and fields on the toolbars, not hovered",
  "--control-foreground": "Labels and icons on the toolbars",
  "--control-hover": "Hovered buttons on the toolbars",
  "--success": "Success messages",
  "--warning": "Warnings",
  "--info": "Information",
  "--destructive": "Deleting and errors",
  "--destructive-foreground": "Labels on delete buttons",
  "--border": "Thin borders and lines",
  "--input": "Frames of form fields",
  "--ring": "The outline of the focused element",
  "--panel": "Song rows and floating panels, over pictures",
  "--overlay": "The page behind a dialog, captions on pictures",
  "--overlay-foreground": "Text on pictures",
  "--toolbar": "The bar behind the buttons",
};
