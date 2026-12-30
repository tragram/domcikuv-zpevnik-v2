/**
 * The Theme tab of /dev: click anything in the app, in light and dark mode side
 * by side, and choose another color for it.
 *
 * The frames show the real app, not a copy of it. A click finds the variables
 * of main.css that paint the point (frame-dom.ts); a new color goes to the
 * variable, so everything that uses it changes, or to that one kind of element,
 * which is only noted down as a change of the code. Edits are shared with the
 * Colors tab and stay until they are saved to main.css or reset (store.ts).
 */
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { songsQueryOptions } from "~/hooks/use-songDB";
import { cn } from "~/lib/utils";
import { errorText } from "../api";
import { pairContrast, pairsIn, type ContrastPair } from "../colors/contrast";
import { describeValue, isThemeColor, splitOpacity } from "../colors/oklch";
import { AppFrame } from "./AppFrame";
import { ColorPanel, type Scope } from "./ColorPanel";
import { elementsUsing, refreshLayers, selectorFor, type Layer, type Picked } from "./frame-dom";
import type { Hues } from "./paint";
import { buildPalette, usableBases, type LayerKind } from "./palette";
import { chip, readHue, resolveColors, toUnit, type Rgba } from "./rgba";
import { useThemeStore, type PartEdit } from "./store";
import { colorNames, dependents, editedTokens, followsBrand, isBaseColor, partnerOf, rawTokens, ROLES, toCssEdits, type Mode, type Values } from "./tokens";

const SIZES = {
  desktop: { width: 1100, height: 700 },
  phone: { width: 390, height: 780 },
};
const SHOWN = { both: ["light", "dark"], light: ["light"], dark: ["dark"] } as const;
const KIND_WORDS: Record<LayerKind, string> = { text: "text", fill: "fill", border: "border" };

const kindOf = (token: string): LayerKind =>
  /foreground$|^--(primary|success|warning|info|destructive)$/.test(token) ? "text"
  : /^--(border|input|ring)$/.test(token) ? "border"
  : "fill";

export function ThemeStudio() {
  const store = useThemeStore();
  const { blocks, brand, overrides, parts, own } = store;
  const { data: songs } = useQuery(songsQueryOptions());
  const songId = songs?.[0]?.id;

  const [page, setPage] = useState({ path: "/", visit: 0 });
  const [shown, setShown] = useState<keyof typeof SHOWN>("both");
  const [isHighContrast, setHighContrast] = useState(false);
  const [size, setSize] = useState<keyof typeof SIZES>("desktop");
  const [isPicking, setPicking] = useState(true);
  const [isComparing, setComparing] = useState(false);
  const [docs, setDocs] = useState<Partial<Record<Mode, Document>>>({});
  const [picked, setPicked] = useState<Picked | null>(null);
  const [layerIndex, setLayerIndex] = useState(0);
  const [scope, setScope] = useState<Scope>("everywhere");
  const [preview, setPreview] = useState<string | null>(null);
  const [places, setPlaces] = useState<Element[]>([]);
  const [isShowingPlaces, setShowingPlaces] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const [status, setStatus] = useState({ isSaving: false, error: "" });
  const [colors, setColors] = useState<{ palette: Record<string, Rgba>; hues: Hues; themes: Partial<Record<Mode, Record<string, Rgba>>> }>(
    { palette: {}, hues: { brand: 0, partner: 0 }, themes: {} },
  );

  const modes = useMemo(
    () => SHOWN[shown].map((mode): Mode => (!isHighContrast ? mode : mode === "dark" ? "dark high-contrast" : "high-contrast")),
    [shown, isHighContrast],
  );
  const edits = useMemo(() => ({ brand, overrides }), [brand, overrides]);
  const tokens = useMemo(
    () => Object.fromEntries(modes.map((mode) => [mode, editedTokens(blocks, edits, mode)])) as Partial<Record<Mode, Values>>,
    [blocks, edits, modes],
  );

  const layer = picked?.layers[layerIndex];
  const token = layer?.token;
  const pickedTokens = picked && tokens[picked.mode];
  const element = layer?.element;
  const part = picked && layer && partFor(picked, layer);
  const findPart = (l: Layer) => {
    const wanted = picked && partFor(picked, l);
    return wanted && parts.find((p) => p.mode === wanted.mode && p.selector === wanted.selector && p.property === wanted.property);
  };
  const savedPart = layer && findPart(layer);
  const value = scope === "element"
    ? savedPart?.to ?? `var(${token})`
    : (token && pickedTokens?.[token]) || "";

  // A single element can get any color; a variable none that points back to it.
  const target = scope === "everywhere" ? token : undefined;
  const palette = useMemo(
    () => pickedTokens && {
      groups: buildPalette(pickedTokens, { hues: colors.hues, own, token: target }),
      bases: usableBases(pickedTokens, target),
      followsBrand: followsBrand(pickedTokens, value),
    },
    [pickedTokens, target, colors.hues, own, value],
  );
  const groups = palette?.groups;
  const solidValue = splitOpacity(value).color;

  // After the frames show the edits (effects of children run first), read the colors back from them.
  const pickedMode = picked?.mode;
  const partner = partnerOf(pickedTokens ?? {}) ?? "--brand";
  useEffect(() => {
    const doc = pickedMode && docs[pickedMode];
    if (doc?.defaultView && groups) {
      const hues = { brand: readHue(doc, "var(--brand)"), partner: readHue(doc, `var(${partner})`) };
      const palette = resolveColors(doc, ["var(--background)", solidValue, ...groups.flatMap((group) => group.swatches.map((swatch) => swatch.value))]);
      setColors((old) => ({ ...old, palette, hues: hues.brand === old.hues.brand && hues.partner === old.hues.partner ? old.hues : hues }));
    }
  }, [docs, pickedMode, partner, groups, solidValue]);
  const isPreviewing = preview !== null && !isComparing;
  const isShowingEdits = preview === null && !isComparing;
  useEffect(() => {
    if (!isShowingEdits) return;
    const themes: Partial<Record<Mode, Record<string, Rgba>>> = {};
    for (const mode of modes) {
      const doc = docs[mode];
      const values = tokens[mode];
      if (doc?.defaultView && values) themes[mode] = resolveColors(doc, colorNames(values).map((name) => `var(${name})`));
    }
    setColors((old) => ({ ...old, themes }));
    setPicked((old) => old && { ...old, layers: refreshPicked(old, themes[old.mode]) });
  }, [docs, modes, tokens, parts, isShowingEdits]);

  const frameValues = (mode: Mode): Values => {
    if (isComparing) return {};
    const values: Values = { ...overrides[mode], ...(brand ? { "--brand": brand } : {}) };
    if (isPreviewing && token && mode === picked?.mode && scope === "everywhere") values[token] = preview;
    return values;
  };
  const frameParts = (mode: Mode): PartEdit[] => {
    if (isComparing) return [];
    const own = parts.filter((p) => p.mode === mode);
    if (!isPreviewing || !part || mode !== part.mode || scope !== "element") return own;
    return [...own, { ...part, to: preview }];
  };

  const choose = (next: Picked, index = 0) => {
    setPicked(next);
    setLayerIndex(index);
    setPreview(null);
    const chosen = next.layers[index];
    const doc = docs[next.mode];
    setPlaces(doc?.defaultView && chosen?.token ? elementsUsing(doc, chosen.token) : []);
    if (!chosen?.token) return;
    const canBeSingle = chosen.element && chosen.element !== doc?.body;
    // A label in the color of the page, or a button in the brand color: hardly
    // anyone who clicks on it wants to change the page or the whole theme.
    const isBorrowed = kindOf(chosen.token) !== chosen.kind || isBaseColor(chosen.token, tokens[next.mode] ?? {});
    setScope(canBeSingle && isBorrowed ? "element" : "everywhere");
  };
  const pick = (next: Picked) => {
    let index = next.point?.layer ?? 0;
    if (picked && isSamePlace(picked, next)) {
      // Again on the same spot: the next layer down, and after the last one the first.
      const usable = next.layers.flatMap((l, i) => (l.token ? [i] : []));
      index = usable.find((i) => i > layerIndex) ?? usable[0] ?? 0;
    }
    choose(next, index);
    panel.current?.scrollTo(0, 0);
  };
  const pickToken = (mode: Mode, name: string) => {
    const rgba = colors.themes[mode]?.[`var(${name})`];
    if (rgba) choose({ mode, title: name, layers: [{ kind: kindOf(name), token: name, rgba, property: "", component: "" }] });
  };

  const change = (value: string) => {
    if (!token || !picked) return;
    // The pointer may still be on the swatch.
    setPreview(null);
    if (scope === "element" && part) store.setPart({ ...part, to: value });
    else store.setValue(picked.mode, token, value);
  };
  const reset = () => {
    if (!token || !picked) return;
    store.checkpoint();
    if (scope === "element") {
      if (savedPart) store.removePart(savedPart);
    } else change(rawTokens(blocks, picked.mode)[token]);
  };

  const cssEdits = useMemo(() => toCssEdits(blocks, edits), [blocks, edits]);
  const save = async () => {
    setStatus({ isSaving: true, error: "" });
    try {
      await store.save();
      setStatus({ isSaving: false, error: "" });
    } catch (error) {
      setStatus({ isSaving: false, error: errorText(error) });
    }
  };
  const loadFrame = useCallback((mode: Mode, doc: Document) => {
    setDocs((old) => ({ ...old, [mode]: doc }));
    setPicked((old) => (old?.mode === mode ? null : old));
    setPlaces([]);
  }, []);

  const isEdited = scope === "element"
    ? !!savedPart
    : !!token && !!picked && (token === "--brand" ? !!brand : token in overrides[picked.mode]);

  const pages = [
    { label: "Song list", path: "/" },
    ...(songId ? [{ label: "Song", path: `/song/${songId}` }] : []),
    { label: "Editor", path: "/edit" },
    { label: "Log in", path: "/login" },
    { label: "All parts", path: "/dev?tool=samples" },
  ];
  const mainMode = modes[0];

  return (
    <div className="flex flex-col gap-4 px-4 pb-16">
      <header className="sticky top-0 z-40 -mx-4 flex flex-wrap items-center gap-2 border-b bg-background px-4 py-2">
        <Choice label="Page" options={pages.map((p) => ({ id: p.path, label: p.label }))} value={page.path} onChange={(path) => { setPicked(null); setPage({ path, visit: page.visit + 1 }); }} />
        <Separator />
        <Choice label="Mode" options={[{ id: "both", label: "Light + dark" }, { id: "light", label: "Light" }, { id: "dark", label: "Dark" }]} value={shown} onChange={setShown} />
        <Button size="sm" isActive={isHighContrast} aria-pressed={isHighContrast} onClick={() => setHighContrast(!isHighContrast)}>High contrast</Button>
        <Separator />
        <Choice label="Size" options={[{ id: "desktop", label: "Desktop" }, { id: "phone", label: "Phone" }]} value={size} onChange={setSize} />
        <Separator />
        <Choice
          label="Clicks"
          options={[{ id: "pick", label: "Pick colors" }, { id: "use", label: "Use the app" }]}
          value={isPicking ? "pick" : "use"}
          onChange={(id) => setPicking(id === "pick")}
        />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={!store.past.length} onClick={store.undo}>Undo</Button>
          <Button size="sm" variant="outline" disabled={!store.future.length} onClick={store.redo}>Redo</Button>
          <Button
            size="sm"
            variant="outline"
            title="Hold to see the theme without your changes"
            disabled={!cssEdits.length && !parts.length}
            onPointerDown={() => setComparing(true)}
            onPointerUp={() => setComparing(false)}
            onPointerLeave={() => setComparing(false)}
          >
            Hold for before
          </Button>
          <Button size="sm" variant="outline" disabled={!cssEdits.length && !parts.length} onClick={store.resetAll}>Reset all</Button>
          <Button size="sm" disabled={!cssEdits.length || status.isSaving} onClick={() => void save()}>
            Save to main.css{cssEdits.length ? ` (${cssEdits.length})` : ""}
          </Button>
        </div>
        {status.error && <p role="alert" className="w-full text-sm text-destructive">{status.error}</p>}
      </header>

      <div className="flex items-start gap-4 max-lg:flex-col">
        <div className={cn("grid w-full min-w-0 flex-1 gap-4", modes.length > 1 && "grid-cols-2")}>
          {modes.map((mode) => (
            <div key={mode} className="flex min-w-0 flex-col gap-1">
              <h2 className="text-sm text-muted-foreground">{mode}</h2>
              <AppFrame
                key={`${mode}-${page.visit}`}
                mode={mode}
                src={page.path}
                size={SIZES[size]}
                tokens={tokens[mode]!}
                values={frameValues(mode)}
                parts={frameParts(mode)}
                isPicking={isPicking}
                onPick={pick}
                onLoad={loadFrame}
                selected={!isPreviewing && !isComparing && picked?.mode === mode && element !== docs[mode]?.body ? element : undefined}
                others={isShowingPlaces && picked?.mode === mode && scope === "everywhere" ? places : []}
              />
            </div>
          ))}
          <p className="col-span-full text-sm text-muted-foreground">
            {isPicking
              ? "Click anything to change its color, and click again to get to what is below it. Scrolling works; to open menus or other pages, switch to “Use the app”."
              : "The app works as usual, in each frame on its own. Ctrl+click picks a color here too, also of a hovered button or in an open menu."}
          </p>
        </div>

        <aside ref={panel} className="flex w-full shrink-0 flex-col gap-5 rounded-lg border bg-card p-3 lg:sticky lg:top-16 lg:max-h-[calc(100dvh-5rem)] lg:w-88 lg:overflow-y-auto lg:pb-16">
          {picked && layer && palette ? (
            <ColorPanel
              picked={picked}
              layer={layer}
              replacementOf={(l) => findPart(l)?.to}
              onLayer={(l) => choose(picked, picked.layers.indexOf(l))}
              scope={scope}
              onScope={setScope}
              onShowPlaces={setShowingPlaces}
              places={places.length}
              followers={token && pickedTokens ? dependents(pickedTokens, token) : []}
              value={value}
              isEdited={isEdited}
              isBase={!!token && isBaseColor(token, pickedTokens ?? {})}
              palette={{ ...palette, colors: colors.palette, hues: colors.hues }}
              own={{ add: store.addOwn, remove: store.removeOwn }}
              onPreview={setPreview}
              onChange={change}
              onStart={store.checkpoint}
              onReset={reset}
              onClose={() => setPicked(null)}
            />
          ) : (
            <ThemeList modes={modes} themes={colors.themes} edited={overrides} onPick={pickToken} />
          )}
          <LowContrast modes={modes} themes={colors.themes} onPick={pickToken} />
          <PartList parts={parts} onRemove={(p) => { store.checkpoint(); store.removePart(p); }} />
          <section className="flex flex-wrap items-center gap-2">
            <h2 className="w-full font-semibold">Versions</h2>
            {store.variants.map((variant) => (
              <span key={variant.id} className="flex items-center">
                <Button size="sm" variant="outline" className="rounded-r-none" onClick={() => store.useVariant(variant)}>{variant.id}</Button>
                <Button size="sm" variant="outline" className="rounded-l-none border-l-0 px-2" aria-label={`Delete version ${variant.id}`} onClick={() => store.removeVariant(variant.id)}>×</Button>
              </span>
            ))}
            <Button size="sm" variant="outline" onClick={store.keepVariant}>Keep this one</Button>
            <p className="w-full text-xs text-muted-foreground">Keeps the whole theme as it is now, to go back to or to compare. Only in this browser.</p>
          </section>
          <p className="text-xs text-muted-foreground">
            High contrast follows {mainMode.includes("high") ? "the normal modes" : "these modes"} wherever it has no color of its own.
          </p>
        </aside>
      </div>
    </div>
  );
}

const isSamePlace = (a: Picked, b: Picked) =>
  a.mode === b.mode && !!a.point && !!b.point &&
  Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y) < 5 &&
  a.layers.length === b.layers.length && a.layers.every((l, i) => l.element === b.layers[i].element);

/** The change of only this kind of element, without its new color. */
const partFor = (picked: Picked, { element, pseudo, token, kind, property }: Layer): Omit<PartEdit, "to"> | undefined =>
  token && element
    ? { mode: picked.mode, selector: selectorFor(element, pseudo), property, label: `${KIND_WORDS[kind]} of ${picked.title}`, from: token }
    : undefined;

/** The layers in their new colors; a variable picked from the list has no element to read it from. */
const refreshPicked = ({ layers }: Picked, theme?: Record<string, Rgba>): Layer[] =>
  refreshLayers(layers).map((layer) => (layer.element ? layer : { ...layer, rgba: theme?.[`var(${layer.token})`] ?? layer.rgba }));

const Separator = () => <span className="h-6 w-px bg-border" />;

function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
      {options.map((option) => (
        <Button key={option.id} size="sm" isActive={option.id === value} aria-pressed={option.id === value} onClick={() => onChange(option.id)}>
          {option.label}
        </Button>
      ))}
    </div>
  );
}

type ListProps = { modes: Mode[]; themes: Partial<Record<Mode, Record<string, Rgba>>>; onPick: (mode: Mode, token: string) => void };

/** Every variable, for when it is easier to find by name than on the page. */
function ThemeList({ modes, themes, edited, onPick }: ListProps & { edited: Record<Mode, Values> }) {
  const names = Object.keys(ROLES).filter((name) => modes.some((mode) => themes[mode]?.[`var(${name})`]));
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">Click something in the app</h2>
      <p className="text-sm text-muted-foreground">Or start from a theme color ({modes.join(" | ")}):</p>
      <ul className="flex flex-col gap-1">
        {names.map((name) => (
          <li key={name} className="flex items-center gap-1.5 text-sm">
            {modes.map((mode) => (
              <button
                key={mode}
                type="button"
                title={`${name}, ${mode}`}
                aria-label={`${name}, ${mode}`}
                className={cn("size-6 shrink-0 cursor-pointer rounded border border-black/20", name in edited[mode] && "outline-2 outline-[#2563eb]")}
                style={chip(themes[mode]?.[`var(${name})`])}
                onClick={() => onPick(mode, name)}
              />
            ))}
            <span className="min-w-0 flex-1 truncate" title={`${name}: ${ROLES[name]}`}>{ROLES[name]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const describeLayer = (name: string) => ROLES[name.split("/")[0]]?.split(":")[0].replace(/\.$/, "") ?? name;

function LowContrast({ modes, themes, onPick }: ListProps) {
  const low = modes.flatMap((mode) => {
    const theme = themes[mode];
    if (!theme) return [];
    return pairsIn(mode)
      .map((pair) => ({ mode, pair, ratio: contrastIn(pair, theme) }))
      .filter(({ pair, ratio }) => ratio < pair.min);
  }).sort((a, b) => a.ratio / a.pair.min - b.ratio / b.pair.min);
  return (
    <details>
      <summary className="cursor-pointer font-semibold">
        Hard to read: {low.length ? `${low.length} ${low.length === 1 ? "place" : "places"}` : "nothing"}
      </summary>
      <ul className="mt-2 flex flex-col gap-1">
        {low.map(({ mode, pair, ratio }) => (
          <li key={`${mode} ${pair.text} ${pair.on.join()}`}>
            <button type="button" className="w-full cursor-pointer rounded px-1 py-0.5 text-left text-xs hover:bg-accent" onClick={() => onPick(mode, pair.text)}>
              <span className="font-semibold">{ratio.toFixed(1)}</span> of {pair.min}, {mode}: {describeLayer(pair.text)}{" "}
              <span className="text-muted-foreground">on {pair.on.map(describeLayer).join(", over ")}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

const contrastIn = (pair: ContrastPair, theme: Record<string, Rgba>) =>
  pairContrast(pair, (name) => toUnit(theme[`var(${name})`] ?? [0, 0, 0, 0]));

/** Changes of single elements, to be made in the code. */
function PartList({ parts, onRemove }: { parts: PartEdit[]; onRemove: (part: PartEdit) => void }) {
  const [isCopied, setCopied] = useState(false);
  if (!parts.length) return null;
  const copy = async () => {
    await navigator.clipboard.writeText([
      "Please make these color changes in the code. I chose them in the Theme tab of /dev; they are not saved anywhere yet.",
      ...parts.map((p) => `- In ${p.mode} mode, ${p.label}: ${p.property} should be ${describeValue(p.to)} instead of ${p.from}. Elements: \`${p.selector}\``),
      ...(parts.every((p) => isThemeColor(p.to)) ? [] : [
        "Some of these are not theme colors. Tell me first if a theme color is close enough to use instead, and do not add a variable that only one place would use.",
      ]),
      "Other modes should stay as they are, and the same type of element should look the same everywhere.",
    ].join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">Changes for the code</h2>
      <ul className="flex flex-col gap-1 text-xs">
        {parts.map((p) => (
          <li key={`${p.mode} ${p.selector} ${p.property}`} className="flex items-start gap-2">
            <span className="flex-1">
              {p.mode}, {p.label}: <span className="font-mono">{p.from} → {describeValue(p.to)}</span>
            </span>
            <button type="button" className="cursor-pointer px-1" aria-label="Remove" onClick={() => onRemove(p)}>×</button>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="outline" onClick={() => void copy()}>{isCopied ? "Copied" : "Copy as a task for Claude"}</Button>
    </section>
  );
}
