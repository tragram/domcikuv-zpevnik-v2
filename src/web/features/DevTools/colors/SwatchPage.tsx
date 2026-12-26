/**
 * Colour tuning, the Colors tab of /dev.
 *
 * Reads the theme blocks of main.css straight from the loaded stylesheet, so
 * every token shows its raw value exactly as written (var() references
 * included) and the page never drifts from the file. Edits are applied as
 * inline custom properties on <body>, which is where main.css re-derives the
 * palette, so the whole page (and every derived colour) updates live.
 * "Copy main.css" patches the edits into the real main.css source (comments
 * and all), ready to paste over the file.
 *
 * "Limit to sRGB" stops the sliders at the edge of sRGB. Colours that are
 * already outside it are shown with less chroma on the whole page, but that is
 * a preview only: it is neither an edit nor part of the copied file.
 */
import Color from "colorjs.io";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { SOURCE_COLORS } from "src/lib/songData";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import mainCss from "~/main.css?raw";
import { formatOklch, maxChroma, parseOklch, resolveHue, type Oklch } from "./oklch";
import SongViewSample from "./SongViewSample";
import { ThemeGallery } from "./ThemeGallery";
import type { LightTheme } from "./themes";

type Mode = "light" | "dark" | "high-contrast" | "dark high-contrast";
const MODES: Mode[] = ["light", "dark", "high-contrast", "dark high-contrast"];

// Theme blocks in main.css, in cascade order, per mode. Selectors are compared
// with whitespace around commas removed (the descendant space is kept).
const BLOCK = {
  root: ":root",
  light: ":root,body",
  hc: ".high-contrast,.high-contrast body",
  hcLight: ".high-contrast:not(.dark),.high-contrast:not(.dark) body",
  dark: ".dark,.dark body",
  hcDark: ".dark.high-contrast,.dark.high-contrast body",
} as const;
const MODE_BLOCKS: Record<Mode, string[]> = {
  light: [BLOCK.root, BLOCK.light],
  dark: [BLOCK.root, BLOCK.light, BLOCK.dark],
  "high-contrast": [BLOCK.root, BLOCK.light, BLOCK.hc, BLOCK.hcLight],
  "dark high-contrast": [BLOCK.root, BLOCK.light, BLOCK.hc, BLOCK.dark, BLOCK.hcDark],
};
// The block an edit made in a mode is written into: the one only that mode
// uses, so the edit never leaks into another mode.
const OWN_BLOCK: Record<Mode, string> = {
  light: BLOCK.light,
  dark: BLOCK.dark,
  "high-contrast": BLOCK.hcLight,
  "dark high-contrast": BLOCK.hcDark,
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The main.css source with edits applied: a declaration already in the target
 * block gets its value replaced in place, otherwise it is appended there.
 */
function patchCss(source: string, edits: [block: string, name: string, value: string][]) {
  let css = source;
  for (const [block, name, value] of edits) {
    const selector = block
      .split(",")
      .map((part) => escapeRe(part.trim()).replace(/ /g, "\\s+"))
      .join("\\s*,\\s*");
    const open = new RegExp(`(^|\\n)[ \\t]*${selector}\\s*\\{`).exec(css);
    if (!open) continue;
    const start = open.index + open[0].length;
    const end = css.indexOf("}", start);
    let body = css.slice(start, end);
    const declaration = new RegExp(`(\\n[ \\t]*${escapeRe(name)}[ \\t]*:[ \\t]*)[^;]*;`);
    body = declaration.test(body)
      ? body.replace(declaration, (_, head: string) => `${head}${value};`)
      : body.replace(/\s*$/, `\n  ${name}: ${value};\n`);
    css = css.slice(0, start) + body + css.slice(end);
  }
  return css;
}

// Non-colour variables: shown as plain numeric parameters.
const PARAMS = ["--status-l", "--status-c"];
const IGNORED = ["--radius"];

// Text/background pairs whose contrast matters.
const PAIRS: [string, string][] = [
  ["--foreground", "--background"],
  ["--foreground", "--card"],
  ["--muted-foreground", "--background"],
  ["--muted-foreground", "--muted"],
  ["--primary-foreground", "--primary-fill"],
  ["--primary", "--background"],
  ["--primary", "--accent"],
  ["--accent-foreground", "--accent"],
  ["--destructive-foreground", "--destructive"],
  ["--destructive", "--background"],
  ["--success", "--background"],
  ["--warning", "--background"],
  ["--info", "--background"],
];

const norm = (selector: string) => selector.replace(/\s*,\s*/g, ",").replace(/\s+/g, " ").trim();

/** Raw custom-property declarations of every theme block, by selector. */
function readThemeBlocks(): Map<string, Map<string, string>> {
  const blocks = new Map<string, Map<string, string>>();
  const wanted = new Set<string>(Object.values(BLOCK));
  const collect = (block: Map<string, string>, style: CSSStyleDeclaration) => {
    for (const name of Array.from(style)) {
      if (name.startsWith("--")) block.set(name, style.getPropertyValue(name).trim());
    }
  };
  // In dev, Tailwind keeps color-mix() fallbacks as @supports blocks nested
  // inside the rule; the browser then moves every declaration after the first
  // nested block into child "nested declarations" rules. Walk them in order.
  const collectNested = (block: Map<string, string>, rules: CSSRuleList) => {
    for (const child of Array.from(rules)) {
      if (child instanceof CSSStyleRule) continue;
      if ("style" in child) collect(block, (child as CSSRule & { style: CSSStyleDeclaration }).style);
      else if ("cssRules" in child) collectNested(block, (child as CSSGroupingRule).cssRules);
    }
  };
  const visit = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule && wanted.has(norm(rule.selectorText))) {
        const key = norm(rule.selectorText);
        const block = blocks.get(key) ?? new Map<string, string>();
        collect(block, rule.style);
        collectNested(block, rule.cssRules);
        blocks.set(key, block);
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

/** Effective raw value of every variable in a mode (later blocks win). */
function rawTokens(blocks: Map<string, Map<string, string>>, mode: Mode) {
  const merged = new Map<string, string>();
  for (const selector of MODE_BLOCKS[mode]) {
    for (const [name, value] of blocks.get(selector) ?? []) merged.set(name, value);
  }
  return merged;
}

// --- colour maths ---------------------------------------------------------
type Rgba = [number, number, number, number];
const toColor = ([r, g, b]: Rgba) => new Color("srgb", [r / 255, g / 255, b / 255]);
const contrast = (a: Rgba, b: Rgba) => toColor(a).contrastWCAG21(toColor(b));
const hex = ([r, g, b]: Rgba) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
const rgbaCss = ([r, g, b, a]: Rgba) => `rgb(${r} ${g} ${b} / ${(a / 255).toFixed(3)})`;
const describe = (c: Rgba) => `${hex(c)}${c[3] < 255 ? ` α${(c[3] / 255).toFixed(2)}` : ""}`;
const same = (a?: Rgba, b?: Rgba) => !!a && !!b && a.every((v, i) => v === b[i]);

/** Resolves each variable, as seen inside <body>, to 8-bit RGBA via a canvas. */
function resolveColors(names: string[]): Record<string, Rgba> {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const probe = document.createElement("div");
  document.body.appendChild(probe);
  const out: Record<string, Rgba> = {};
  for (const name of names) {
    probe.style.color = `var(${name})`;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = getComputedStyle(probe).color;
    ctx.fillRect(0, 0, 1, 1);
    out[name] = Array.from(ctx.getImageData(0, 0, 1, 1).data) as Rgba;
  }
  probe.remove();
  return out;
}

// Half a step of 8-bit colour: less is invisible, and color-mix() rounds that
// much even for plain white.
const HALF_STEP = 0.5 / 255;

/** A variable's colour as seen inside <body>, unclipped. */
function readColor(probe: HTMLElement, name: string) {
  probe.style.color = `var(${name})`;
  return new Color(getComputedStyle(probe).color);
}

/**
 * The variables whose colour is outside sRGB, with the highest chroma that
 * fits. `limit` also shows them with that chroma, as inline properties on
 * <body>. Names go in declaration order, so a colour derived from a limited
 * one is measured after the limit.
 */
function findOutsideSrgb(names: string[], limit: boolean): Record<string, number> {
  const probe = document.createElement("div");
  document.body.appendChild(probe);
  const outside: Record<string, number> = {};
  for (const name of names) {
    const color = readColor(probe, name);
    if (color.inGamut("srgb", { epsilon: HALF_STEP })) continue;
    const [l, , h] = color.to("oklch").coords.map((v) => v ?? 0);
    outside[name] = maxChroma(l, h);
    if (limit) document.body.style.setProperty(name, `oklch(${l} ${outside[name]} ${h} / ${color.alpha})`);
  }
  probe.remove();
  return outside;
}

function readBrandHue(): number {
  const probe = document.createElement("div");
  document.body.appendChild(probe);
  const hue = readColor(probe, "--brand").to("oklch").coords[2] ?? 0;
  probe.remove();
  return hue;
}

type Overrides = Record<Mode, Record<string, string>>;
const noOverrides = (): Overrides => ({ light: {}, dark: {}, "high-contrast": {}, "dark high-contrast": {} });
type Snapshot = { brand: string | null; overrides: Overrides };

/** Original | current colour, side by side. */
function DuoSwatch({ original, variable, className }: { original?: Rgba; variable: string; className?: string }) {
  return (
    <div className={cn("flex shrink-0 overflow-hidden rounded-md border", className)}>
      <div className="flex-1" title="original" style={{ background: original ? rgbaCss(original) : `var(${variable})` }} />
      <div className="flex-1" title="current" style={{ background: `var(${variable})` }} />
    </div>
  );
}

/** The theme the app is in now. */
function currentMode(): Mode {
  const { classList } = document.documentElement;
  const theme = classList.contains("dark") ? "dark" : "light";
  if (!classList.contains("high-contrast")) return theme;
  return theme === "dark" ? "dark high-contrast" : "high-contrast";
}

export function SwatchPage() {
  const [mode, setMode] = useState<Mode>(currentMode);
  const [brand, setBrand] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Overrides>(noOverrides);
  const [blocks] = useState(readThemeBlocks);
  const [resolved, setResolved] = useState<Record<string, Rgba>>({});
  // The same colours with no edits (default brand), for the duo swatches.
  const [baseline, setBaseline] = useState<Record<string, Rgba>>({});
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [copied, setCopied] = useState(false);
  const [limitSrgb, setLimitSrgb] = useState(true);
  // Variables outside sRGB, with the highest chroma that would fit.
  const [outside, setOutside] = useState<Record<string, number>>({});
  const [brandHue, setBrandHue] = useState(0);

  const defaultBrand = blocks.get(BLOCK.root)?.get("--brand") ?? "";
  const raw = useMemo(() => rawTokens(blocks, mode), [blocks, mode]);
  const colorNames = useMemo(
    () => [...raw.keys()].filter((n) => n !== "--brand" && !PARAMS.includes(n) && !IGNORED.includes(n)),
    [raw],
  );

  // Apply mode classes (restored on leave) and inline overrides on <body>.
  // A layout effect placed before the one below: it has to see the classes
  // before they are changed.
  const originalClasses = useRef<string | null>(null);
  useLayoutEffect(() => {
    originalClasses.current = document.documentElement.className;
    return () => {
      document.documentElement.className = originalClasses.current ?? "";
    };
  }, []);
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.remove("light", "dark", "high-contrast");
    html.classList.add(...mode.split(" "));
    const body = document.body;
    // The brand first: the others derive from it.
    const names = ["--brand", ...colorNames];
    // The previous run's cleanup removed its overrides, so this is the original.
    const original = resolveColors(names);
    const applied = { ...overrides[mode], ...(brand ? { "--brand": brand } : {}) };
    for (const [name, value] of Object.entries(applied)) body.style.setProperty(name, value);
    const hue = readBrandHue();
    const outsideSrgb = findOutsideSrgb(names, limitSrgb);
    // Read the resulting colours back from the DOM once the styles apply.
    const frame = requestAnimationFrame(() => {
      setBaseline(original);
      setResolved(resolveColors(names));
      setOutside(outsideSrgb);
      setBrandHue(hue);
    });
    return () => {
      cancelAnimationFrame(frame);
      for (const name of [...Object.keys(applied), ...Object.keys(outsideSrgb)]) body.style.removeProperty(name);
    };
  }, [mode, brand, overrides, colorNames, limitSrgb]);

  const valueOf = (name: string) => overrides[mode][name] ?? raw.get(name) ?? "";
  const setValue = useCallback(
    (name: string, value: string) =>
      setOverrides((prev) => {
        const forMode = { ...prev[mode] };
        if (value === raw.get(name)) delete forMode[name];
        else forMode[name] = value;
        return { ...prev, [mode]: forMode };
      }),
    [mode, raw],
  );

  // Undo covers the coarse actions (resets, themes and brand presets); a snapshot is
  // taken right before each of them.
  const checkpoint = () => setHistory((h) => [...h, { brand, overrides }]);
  const undo = () => {
    const last = history.at(-1);
    if (!last) return;
    setBrand(last.brand);
    setOverrides(last.overrides);
    setHistory(history.slice(0, -1));
  };
  const resetAll = () => {
    checkpoint();
    setOverrides(noOverrides());
    setBrand(null);
  };
  const pickBrand = (value: string | null) => {
    checkpoint();
    setBrand(value);
  };
  // Replaces all light edits: a theme only makes sense as a whole.
  const applyTheme = ({ tokens }: Pick<LightTheme, "tokens">) => {
    checkpoint();
    const edits = Object.entries(tokens).filter(([name, value]) => value !== raw.get(name));
    setOverrides((prev) => ({ ...prev, light: Object.fromEntries(edits) }));
  };
  // Turns the previewed sRGB version of a colour into an edit.
  const fitToken = (name: string, value: Oklch) => {
    checkpoint();
    const fitted = formatOklch({ ...value, c: maxChroma(value.l, resolveHue(value.h, brandHue)) });
    if (name === "--brand") setBrand(fitted);
    else setValue(name, fitted);
  };
  const resetToken = (name: string) => {
    checkpoint();
    setValue(name, raw.get(name) ?? "");
  };

  // The whole main.css with the edits applied, ready to paste over the file.
  const css = useMemo(() => {
    const edits: [string, string, string][] = [];
    if (brand && brand !== defaultBrand) edits.push([BLOCK.root, "--brand", brand]);
    for (const m of MODES) {
      for (const [name, value] of Object.entries(overrides[m])) edits.push([OWN_BLOCK[m], name, value]);
    }
    return patchCss(mainCss, edits);
  }, [brand, defaultBrand, overrides]);

  if (!defaultBrand) {
    return <p className="p-8">Could not find the theme blocks of main.css in the loaded stylesheets.</p>;
  }

  const brandParsed = parseOklch(brand ?? defaultBrand);
  const editCount = Object.values(overrides).reduce((n, o) => n + Object.keys(o).length, 0) + (brand && brand !== defaultBrand ? 1 : 0);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pb-16 sm:px-8">
      {/* Sticky so the actions stay reachable without covering any content. */}
      <header className="sticky top-0 z-40 -mx-4 flex flex-wrap items-center gap-2 border-b bg-background/95 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8">
        <h1 className="mr-auto text-2xl font-bold">Colors</h1>
        {MODES.map((m) => (
          <Button key={m} size="sm" isActive={m === mode} onClick={() => setMode(m)}>
            {m}
          </Button>
        ))}
        <span className="mx-1 h-6 w-px bg-border" />
        <Button
          size="sm"
          isActive={limitSrgb}
          aria-pressed={limitSrgb}
          title="Sliders stop at the edge of sRGB; colors outside it are shown with less chroma (preview only)"
          onClick={() => setLimitSrgb(!limitSrgb)}
        >
          limit to sRGB
        </Button>
        <Button size="sm" variant="outline" disabled={!history.length} onClick={undo}>
          undo{history.length ? ` (${history.length})` : ""}
        </Button>
        <Button size="sm" variant="outline" disabled={!editCount} onClick={resetAll}>
          reset all
        </Button>
        <Button
          size="sm"
          variant="default"
          onClick={() => {
            void navigator.clipboard.writeText(css);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "copied" : `copy main.css${editCount ? ` (${editCount} edits)` : ""}`}
        </Button>
      </header>

      {/* The samples would pick up the dark: and hc: styles in other modes. */}
      {mode === "light" ? (
        <ThemeGallery base={raw} brand={brand ?? defaultBrand} valueOf={valueOf} onPick={applyTheme} />
      ) : (
        <Button size="sm" variant="outline" className="self-start" onClick={() => setMode("light")}>
          choose a light theme (switches to light)
        </Button>
      )}

      {/* Brand */}
      <section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto font-semibold">--brand</h2>
          <Button size="sm" variant="outline" onClick={() => pickBrand(null)}>default</Button>
          {Object.entries(SOURCE_COLORS).map(([id, { theme }]) => (
            <Button key={id} size="sm" variant="outline" onClick={() => pickBrand(theme)}>
              {id}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <DuoSwatch original={baseline["--brand"]} variable="--brand" className="h-12 w-16" />
          <input
            className="min-w-64 flex-1 rounded-md border bg-background px-2 py-1 font-mono text-sm"
            value={brand ?? defaultBrand}
            onChange={(e) => setBrand(e.target.value)}
          />
        </div>
        <SrgbNote max={outside["--brand"]} limited={limitSrgb} onFit={brandParsed && !brandParsed.from ? () => fitToken("--brand", brandParsed) : undefined} />
        {brandParsed && !brandParsed.from && (
          <OklchSliders value={brandParsed} hue={+brandParsed.h} hueEditable limitSrgb={limitSrgb} onChange={(v) => setBrand(formatOklch(v))} />
        )}
      </section>

      {/* Live preview with real components */}
      <section className="flex flex-col gap-3 rounded-lg border bg-background p-4">
        <h2 className="font-semibold">Preview</h2>
        <div className="flex flex-wrap gap-2">
          <Button>default</Button>
          <Button isActive>active</Button>
          <Button variant="outline">outline</Button>
          <Button variant="secondary">secondary</Button>
          <Button variant="ghost">ghost</Button>
          <Button variant="destructive">destructive</Button>
          <Button variant="destructive-outline">destructive outline</Button>
          <Button variant="link">link</Button>
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          <span className="text-success">success</span>
          <span className="text-warning">warning</span>
          <span className="text-info">info</span>
          <span className="text-destructive">destructive</span>
          <span className="text-muted-foreground">muted text</span>
          <span className="rounded bg-muted px-1">bg-muted</span>
          <span className="rounded bg-accent px-1 text-accent-foreground">accent</span>
          <span className="rounded bg-control-surface px-1 text-primary">control-surface</span>
          <span className="rounded bg-illustration-tint px-1">illustration-tint</span>
        </div>
        <div className="rounded-md border bg-card p-3 font-semibold">
          <span className="text-primary">Am</span>Chci ve vzduchu <span className="text-primary">C</span>zas cítit
          nedaleké <span className="text-primary">G</span>moře
        </div>
      </section>

      <SongViewSample />


      {/* Parameters */}
      <section className="flex flex-wrap gap-4 rounded-lg border bg-card p-4">
        {PARAMS.filter((p) => raw.has(p)).map((name) => (
          <label key={name} className="flex items-center gap-2 font-mono text-sm">
            {name}
            <input
              className={cn("w-24 rounded-md border bg-background px-2 py-1", overrides[mode][name] && "border-primary")}
              value={valueOf(name)}
              onChange={(e) => setValue(name, e.target.value)}
            />
          </label>
        ))}
      </section>

      {/* Tokens */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {colorNames.map((name) => {
          const value = valueOf(name);
          const alias = value.match(/^var\((--[\w-]+)\)$/)?.[1];
          const parsed = parseOklch(value);
          const rgba = resolved[name];
          const original = baseline[name];
          const changed = rgba && original && !same(rgba, original);
          const edited = name in overrides[mode];
          return (
            <div key={name} className={cn("flex flex-col gap-2 rounded-lg border bg-card p-3", edited && "border-primary")}>
              <div className="flex items-center gap-3">
                <DuoSwatch original={original} variable={name} className="h-10 w-14" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-sm font-semibold">{name}</div>
                  <div className="truncate font-mono text-xs text-muted-foreground">
                    {alias && `→ ${alias} `}
                    {rgba && (changed ? `${describe(original)} → ${describe(rgba)}` : describe(rgba))}
                  </div>
                </div>
                {edited && (
                  <Button size="sm" variant="ghost" onClick={() => resetToken(name)}>
                    reset
                  </Button>
                )}
              </div>
              <input
                className="w-full rounded-md border bg-background px-2 py-1 font-mono text-xs"
                value={value}
                onChange={(e) => setValue(name, e.target.value)}
              />
              <SrgbNote max={outside[name]} limited={limitSrgb} onFit={parsed && (() => fitToken(name, parsed))} />
              {parsed && (
                <OklchSliders
                  value={parsed}
                  hue={resolveHue(parsed.h, brandHue)}
                  hueEditable={/^[\d.]+$/.test(parsed.h)}
                  limitSrgb={limitSrgb}
                  onChange={(v) => setValue(name, formatOklch(v))}
                />
              )}
            </div>
          );
        })}
      </section>

      {/* Contrast */}
      <section className="rounded-lg border bg-card p-4">
        <h2 className="mb-2 font-semibold">Contrast (WCAG; 4.5 for text, 3 for large text / icons)</h2>
        <div className="grid gap-1 sm:grid-cols-2">
          {PAIRS.filter(([fg, bg]) => resolved[fg] && resolved[bg]).map(([fg, bg]) => {
            const ratio = contrast(resolved[fg], resolved[bg]);
            const before = baseline[fg] && baseline[bg] ? contrast(baseline[fg], baseline[bg]) : ratio;
            return (
              <div key={fg + bg} className="flex items-center gap-2 font-mono text-xs">
                <span className="rounded px-2 py-1 font-sans text-sm font-semibold" style={{ color: `var(${fg})`, background: `var(${bg})` }}>
                  Aa
                </span>
                <span className="flex-1 truncate">{fg} on {bg}</span>
                {before.toFixed(1) !== ratio.toFixed(1) && (
                  <span className="text-muted-foreground">{before.toFixed(1)} →</span>
                )}
                <span className={cn("font-semibold", ratio < 3 ? "text-destructive" : ratio < 4.5 ? "text-warning" : "text-success")}>
                  {ratio.toFixed(1)}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Export preview: the full file "copy main.css" puts on the clipboard. */}
      <details className="rounded-lg border bg-card p-4">
        <summary className="cursor-pointer font-semibold">
          main.css{editCount ? ` with ${editCount} edits` : ""} (paste over src/web/main.css)
        </summary>
        <pre className="mt-3 max-h-[32rem] overflow-auto rounded-md border bg-background p-2 font-mono text-xs">{css}</pre>
      </details>
    </div>
  );
}

/** Marks a colour outside sRGB; "apply" makes the reduced chroma an edit. */
function SrgbNote({ max, limited, onFit }: { max?: number; limited: boolean; onFit?: () => void }) {
  if (max === undefined) return null;
  return (
    <div className="flex items-center gap-2 text-xs text-warning">
      <span className="flex-1">
        outside sRGB, {limited ? "shown with" : "fits with"} C {max}
      </span>
      {onFit && (
        <Button size="sm" variant="outline" onClick={onFit}>
          apply
        </Button>
      )}
    </div>
  );
}

type OklchSlidersProps = {
  value: Oklch;
  /** The hue in degrees, also when `value.h` is relative to the brand. */
  hue: number;
  hueEditable: boolean;
  limitSrgb: boolean;
  onChange: (v: Oklch) => void;
};

function OklchSliders({ value, hue, hueEditable, limitSrgb, onChange }: OklchSlidersProps) {
  // The chroma from before L or H lowered it, so that it comes back when they
  // move back. Valid only while the value is still the one set here.
  const [lowered, setLowered] = useState<{ chroma: number; result: string } | null>(null);
  const max = maxChroma(value.l, hue);
  const change = (next: Oklch, nextHue: number) => {
    if (!limitSrgb || next.c === "c") return onChange(next);
    const chroma = lowered?.result === formatOklch(value) ? lowered.chroma : next.c;
    const result = { ...next, c: Math.min(chroma, maxChroma(next.l, nextHue)) };
    setLowered({ chroma, result: formatOklch(result) });
    onChange(result);
  };
  const changeChroma = (c: number) => {
    setLowered(null);
    onChange({ ...value, c: limitSrgb ? Math.min(c, max) : c });
  };
  const slider = (label: string, v: number, sliderMax: number, step: number, set: (n: number) => void, note = "") => (
    <label className="flex items-center gap-2 font-mono text-xs">
      <span className="w-3">{label}</span>
      <input type="range" min={0} max={sliderMax} step={step} value={v} onChange={(e) => set(+e.target.value)} className="min-w-0 flex-1 accent-(--primary)" />
      <span className="w-24 text-right">
        {+v.toFixed(4)}
        <span className="text-muted-foreground">{note}</span>
      </span>
    </label>
  );
  return (
    <div className="flex flex-col gap-1">
      {slider("L", value.l, 1, 0.005, (l) => change({ ...value, l }, hue))}
      {value.c !== "c" && slider("C", value.c, 0.37, 0.001, changeChroma, ` / ${max}`)}
      {hueEditable && slider("H", +value.h, 360, 1, (h) => change({ ...value, h: String(h) }, h))}
    </div>
  );
}
