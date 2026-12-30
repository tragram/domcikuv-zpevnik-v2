/**
 * Colour tuning, the Colors tab of /dev: every variable with its value. The
 * Theme tab changes the same ones by clicking on the app.
 *
 * Reads the theme blocks of main.css straight from the loaded stylesheet, so
 * every token shows its raw value exactly as written (var() references
 * included) and the page never drifts from the file. Edits are applied as
 * inline custom properties on <body>, which is where main.css re-derives the
 * palette, so the whole page (and every derived colour) updates live.
 * "Save to main.css" writes only the edited declarations into the file, so
 * whatever else changed in it meanwhile is kept. "Copy" puts the whole patched
 * file on the clipboard instead. Changes to the file show up here by themselves.
 *
 * "Limit to sRGB" stops the sliders at the edge of sRGB. Colours that are
 * already outside it are shown with less chroma on the whole page, but that is
 * a preview only: it is neither an edit nor part of the copied file.
 */
import Color from "colorjs.io";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { patchCss, THEME_BLOCK } from "src/lib/contracts/theme-css";
import { SOURCE_COLORS } from "src/lib/songData";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import mainCss from "~/main.css?raw";
import { errorText } from "../api";
import { describeRgba, isSameRgba, readHue, resolveColors, rgbaCss, toHex, toUnit, type Rgba } from "../theme/rgba";
import { useThemeStore } from "../theme/store";
import { colorNames as colorsIn, MODES, PARAMS, rawTokens, toCssEdits, type Mode } from "../theme/tokens";
import { describePair, pairContrast, pairsIn, surfaceCss, type ContrastPair } from "./contrast";
import { baseOf, formatOklch, maxChroma, parseOklch, resolveHue, splitOpacity, withOpacity, type Oklch } from "./oklch";
import { OklchSliders, RgbToOklch } from "./OklchSliders";
import { OpacitySlider } from "./OpacitySlider";
import SongViewSample from "./SongViewSample";

/** The contrast of a pair, in colors read by readVariables. */
const contrastIn = (pair: ContrastPair, colors: Record<string, Rgba>) =>
  pairContrast(pair, (name) => toUnit(colors[name]));
/** Each variable as seen inside <body>. */
const readVariables = (names: string[]): Record<string, Rgba> => {
  const colors = resolveColors(document, names.map((name) => `var(${name})`));
  return Object.fromEntries(names.map((name) => [name, colors[`var(${name})`]]));
};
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
  // The edits are shared with the Theme tab.
  const { blocks, brand, overrides, past, checkpoint, undo, resetAll, setBrand, setValue: setValueIn } = useThemeStore();
  const [resolved, setResolved] = useState<Record<string, Rgba>>({});
  // The same colours with no edits (default brand), for the duo swatches.
  const [baseline, setBaseline] = useState<Record<string, Rgba>>({});
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [limitSrgb, setLimitSrgb] = useState(true);
  // Variables outside sRGB, with the highest chroma that would fit.
  const [outside, setOutside] = useState<Record<string, number>>({});
  const [hues, setHues] = useState<Record<string, number>>({});

  const defaultBrand = blocks[THEME_BLOCK.root]?.["--brand"] ?? "";
  const raw = useMemo(() => rawTokens(blocks, mode), [blocks, mode]);
  const colorNames = useMemo(
    () => colorsIn(raw).filter((n) => n !== "--brand"),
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
    const original = readVariables(names);
    const applied = { ...overrides[mode], ...(brand ? { "--brand": brand } : {}) };
    for (const [name, value] of Object.entries(applied)) body.style.setProperty(name, value);
    const baseHues = Object.fromEntries(names.map((name) => [name, readHue(document, `var(${name})`)]));
    const outsideSrgb = findOutsideSrgb(names, limitSrgb);
    // Read the resulting colours back from the DOM once the styles apply.
    const frame = requestAnimationFrame(() => {
      setBaseline(original);
      setResolved(readVariables(names));
      setOutside(outsideSrgb);
      setHues(baseHues);
    });
    return () => {
      cancelAnimationFrame(frame);
      for (const name of [...Object.keys(applied), ...Object.keys(outsideSrgb)]) body.style.removeProperty(name);
    };
  }, [mode, brand, overrides, colorNames, limitSrgb]);

  const valueOf = (name: string) => overrides[mode][name] ?? raw[name] ?? "";
  const setValue = (name: string, value: string) => setValueIn(mode, name, value);

  // Undo covers the coarse actions (resets and picked colors), not every move of a slider.
  const pickBrand = (value: string | null) => {
    checkpoint();
    setBrand(value);
  };
  // Turns the previewed sRGB version of a colour into an edit.
  const fitToken = (name: string, value: Oklch, opacity = 100) => {
    checkpoint();
    const fitted = withOpacity(formatOklch({ ...value, c: maxChroma(value.l, resolveHue(value.h, hues[baseOf(value)] ?? 0)) }), opacity);
    if (name === "--brand") setBrand(fitted);
    else setValue(name, fitted);
  };
  const resetToken = (name: string) => {
    checkpoint();
    setValue(name, raw[name] ?? "");
  };

  const edits = useMemo(() => toCssEdits(blocks, { brand, overrides }), [blocks, brand, overrides]);
  // The whole main.css with the edits applied, ready to paste over the file.
  const css = useMemo(() => (defaultBrand ? patchCss(mainCss, edits) : ""), [defaultBrand, edits]);
  const save = async () => {
    setSaving(true);
    setSaveError("");
    try {
      await useThemeStore.getState().save();
    } catch (error) {
      setSaveError(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  if (!defaultBrand) {
    return <p className="p-8">Could not find the theme blocks of main.css in the loaded stylesheets.</p>;
  }

  const brandParsed = parseOklch(brand ?? defaultBrand);
  const editCount = edits.length;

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
        <Button size="sm" variant="outline" disabled={!past.length} onClick={undo}>
          undo
        </Button>
        <Button size="sm" variant="outline" disabled={!editCount} onClick={resetAll}>
          reset all
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            void navigator.clipboard.writeText(css);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "copied" : "copy main.css"}
        </Button>
        <Button size="sm" disabled={!editCount || saving} onClick={() => void save()}>
          save to main.css{editCount ? ` (${editCount})` : ""}
        </Button>
        {saveError && <p role="alert" className="w-full text-sm text-destructive">{saveError}</p>}
      </header>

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
        <RgbToOklch text={brand ?? defaultBrand} onConvert={(v) => setBrand(formatOklch(v))} />
        <SrgbNote max={outside["--brand"]} limited={limitSrgb} onFit={brandParsed && !brandParsed.from ? () => fitToken("--brand", brandParsed) : undefined} />
        {brandParsed && !brandParsed.from && (
          <OklchSliders value={brandParsed} limitSrgb={limitSrgb} onChange={(v) => setBrand(formatOklch(v))} />
        )}
      </section>

      {/* Live preview with real components */}
      <section className="flex flex-col gap-3 rounded-lg border bg-background p-4">
        <h2 className="font-semibold">Preview</h2>
        <div className="flex flex-wrap gap-2">
          <Button>default</Button>
          <Button isActive>toggle on</Button>
          <Button isActive={false}>toggle off</Button>
          <Button variant="outline">outline</Button>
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
          <span className="rounded bg-secondary px-1 text-secondary-foreground">secondary</span>
          <span className="rounded bg-control px-1 text-control-foreground">control</span>
          <span className="rounded bg-control-hover px-1 text-control-foreground">control-hover</span>
          <span className="rounded bg-panel px-1">panel</span>
          <span className="rounded bg-overlay px-1 text-overlay-foreground">overlay</span>
        </div>
        <div className="rounded-md border bg-card p-3 font-semibold">
          <span className="text-primary">Am</span>Chci ve vzduchu <span className="text-primary">C</span>zas cítit
          nedaleké <span className="text-primary">G</span>moře
        </div>
      </section>

      <SongViewSample />

      {/* Parameters */}
      <section className="flex flex-wrap gap-4 rounded-lg border bg-card p-4">
        {PARAMS.filter((p) => p in raw).map((name) => (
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
          const { color, opacity } = splitOpacity(value);
          const parsed = parseOklch(color);
          const setColor = (v: Oklch) => setValue(name, withOpacity(formatOklch(v), opacity));
          const rgba = resolved[name];
          const original = baseline[name];
          const changed = rgba && original && !isSameRgba(rgba, original);
          const edited = name in overrides[mode];
          return (
            <div key={name} className={cn("flex flex-col gap-2 rounded-lg border bg-card p-3", edited && "border-primary")}>
              <div className="flex items-center gap-3">
                <DuoSwatch original={original} variable={name} className="h-10 w-14" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-sm font-semibold">{name}</div>
                  <div className="truncate font-mono text-xs text-muted-foreground">
                    {alias && `→ ${alias} `}
                    {rgba && (changed ? `${describeRgba(original)} → ${describeRgba(rgba)}` : describeRgba(rgba))}
                  </div>
                </div>
                {edited && (
                  <Button size="sm" variant="outline" onClick={() => resetToken(name)}>
                    reset
                  </Button>
                )}
              </div>
              <input
                className="w-full rounded-md border bg-background px-2 py-1 font-mono text-xs"
                value={value}
                onChange={(e) => setValue(name, e.target.value)}
              />
              <RgbToOklch text={color} onConvert={setColor} />
              <SrgbNote max={outside[name]} limited={limitSrgb} onFit={parsed && (() => fitToken(name, parsed, opacity))} />
              {parsed && (
                <OklchSliders
                  value={parsed}
                  brandHue={hues[baseOf(parsed)] ?? 0}
                  limitSrgb={limitSrgb}
                  onChange={setColor}
                />
              )}
              <OpacitySlider opacity={opacity} color={rgba ? toHex(rgba) : "gray"} onChange={(o) => setValue(name, withOpacity(color, o))} />
            </div>
          );
        })}
      </section>

      {/* Contrast */}
      <section className="rounded-lg border bg-card p-4">
        <h2 className="mb-2 font-semibold">Contrast</h2>
        <p className="mb-2 text-sm text-muted-foreground">
          WCAG: 4.5 for text, 3 for large text and icons; the main text aims for 7. Transparent colors are measured on what is below them, listed from the top.
        </p>
        <div className="grid gap-x-6 gap-y-1 lg:grid-cols-2">
          {Object.keys(resolved).length > 0 && pairsIn(mode).map((pair) => {
            const name = describePair(pair);
            const ratio = contrastIn(pair, resolved);
            const before = contrastIn(pair, baseline);
            return (
              <div key={name} className="flex items-center gap-2 font-mono text-xs">
                <span className="rounded px-2 py-1 font-sans text-sm font-semibold" style={{ color: `var(${pair.text})`, background: surfaceCss(pair.on) }}>
                  Aa
                </span>
                <span className="flex-1 truncate" title={name}>{name}</span>
                {before.toFixed(1) !== ratio.toFixed(1) && (
                  <span className="text-muted-foreground">{before.toFixed(1)} →</span>
                )}
                <span className={cn("font-semibold", ratio < 3 ? "text-destructive" : ratio < pair.min ? "text-warning" : "text-success")}>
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
