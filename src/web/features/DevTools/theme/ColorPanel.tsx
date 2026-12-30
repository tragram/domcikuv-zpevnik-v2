/** Changes the color of what was clicked: its layers, the swatches, and where the color is used. */
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { describeValue, formatOklch, isThemeColor, splitOpacity, withOpacity } from "../colors/oklch";
import { RgbToOklch } from "../colors/OklchSliders";
import { ColorPicker } from "./ColorPicker";
import type { Layer, Picked } from "./frame-dom";
import { toOwnColor, toPaint, type Hues, type Paint } from "./paint";
import type { SwatchGroup } from "./palette";
import { chip, contrastOn, describeRgba, fade, isSameRgba, type Rgba } from "./rgba";
import { ROLES } from "./tokens";

const KINDS = { text: "Text or icon", fill: "Fill", border: "Border" };

export type Scope = "everywhere" | "element";

type ColorPanelProps = {
  picked: Picked;
  layer: Layer;
  onLayer: (layer: Layer) => void;
  /** What this kind of element gets instead, if it was changed. */
  replacementOf: (layer: Layer) => string | undefined;
  scope: Scope;
  onScope: (scope: Scope) => void;
  /** While the pointer is on the scope buttons: shows the places. */
  onShowPlaces: (show: boolean) => void;
  places: number;
  /** The variables that follow this one. */
  followers: string[];
  /** As written in main.css, or what a single element gets. */
  value: string;
  isEdited: boolean;
  /** Most other colors are made from this one. */
  isBase: boolean;
  palette: { groups: SwatchGroup[]; colors: Record<string, Rgba>; hues: Hues; bases: string[]; followsBrand: boolean };
  /** Colors kept by the user. */
  own: { add: (color: string) => void; remove: (color: string) => void };
  /** Shows a color for as long as the pointer is on it. */
  onPreview: (value: string | null) => void;
  onChange: (value: string) => void;
  /** Before a change that undo should take back. */
  onStart: () => void;
  onReset: () => void;
  onClose: () => void;
};

export function ColorPanel(props: ColorPanelProps) {
  const { picked, layer, scope, value, palette, places, followers } = props;
  const canChangeAll = scope === "everywhere";
  const contrastWith = contrastFor(picked.layers, layer, scope, palette.colors["var(--background)"]);
  const now = contrastWith?.(layer.rgba);
  const { color, opacity } = splitOpacity(value);
  const [r, g, b] = layer.rgba;
  // Not computed yet right after a click.
  const computed = palette.colors[color] ?? [r, g, b, 255];
  const paint = toPaint(color, computed, palette);
  const setPaint = (next: Paint) => {
    // A variable that is see-through itself, such as --panel, stays so.
    const own = color.startsWith("oklch(") ? 1 : computed[3] / 255;
    props.onChange(withOpacity(formatOklch(next), Math.round(opacity * own)));
  };
  const replacement = (l: Layer) => {
    const to = props.replacementOf(l);
    return to && ` → ${describeValue(to)}`;
  };
  const canBeSingle = !!layer.element && layer.element !== layer.element.ownerDocument.body;

  return (
    <section className="flex flex-col gap-3" aria-label="Selected color">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold" title={picked.title}>{picked.title}</h2>
          <p className="text-xs text-muted-foreground">in {picked.mode} mode</p>
        </div>
        <Button size="sm" variant="outline" onClick={props.onClose}>done</Button>
      </div>

      <ul className="flex flex-col gap-1" aria-label="Layers">
        {picked.layers.map((l, i) => (
          <li key={i}>
            <button
              type="button"
              disabled={!l.token}
              aria-pressed={l === layer}
              onClick={() => props.onLayer(l)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-sm enabled:cursor-pointer enabled:hover:bg-accent disabled:opacity-60",
                l === layer && "border-primary bg-accent",
              )}
            >
              <span className="size-6 shrink-0 rounded border" style={chip(l.rgba)} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  {KINDS[l.kind]}{l.pseudo && " beside or behind it"}<span className="text-muted-foreground" title={l.token && ROLES[l.token]}> · {(l.token && ROLES[l.token]) ?? l.component}</span>
                </span>
                <span className="block truncate font-mono text-xs text-muted-foreground">
                  {l.token ?? (l.isPicture ? "a picture" : "not a theme color")}
                  {l.token && l.component && ` in ${l.component}`}
                  {replacement(l)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {layer.token && (
        <>
          <div className="rounded-md bg-muted p-2 text-sm">
            <p><span className="text-muted-foreground">Theme color:</span> {ROLES[layer.token] ?? layer.token}</p>
            {canChangeAll && followers.length > 0 && (
              <p className="mt-1 text-xs text-muted-foreground" title={followers.join(", ")}>
                {props.isBase && "A base color: "}
                {followers.length} other {followers.length === 1 ? "color follows" : "colors follow"} it
                {followers.length <= 5 && ` (${followers.join(", ")})`}
              </p>
            )}
          </div>

          <div
            className="flex gap-2"
            role="group"
            aria-label="Where to change it"
            onPointerEnter={() => props.onShowPlaces(true)}
            onPointerLeave={() => props.onShowPlaces(false)}
          >
            <Button size="sm" className="flex-1" isActive={scope === "everywhere"} aria-pressed={scope === "everywhere"} onClick={() => props.onScope("everywhere")}>
              Everywhere{places > 0 && ` (${places} here)`}
            </Button>
            <Button size="sm" className="flex-1" isActive={scope === "element"} aria-pressed={scope === "element"} disabled={!canBeSingle} onClick={() => props.onScope("element")}>
              Only this part
            </Button>
          </div>
          {scope === "element" && (
            <p className="text-xs text-muted-foreground">
              Gives this kind of element another color. That is a change of the code: it is shown here and listed below for copying, but not saved to main.css.
              {!isThemeColor(value) && <strong> This one is not a theme color: good for trying out, but it will not change with the rest of the theme.</strong>}
            </p>
          )}

          <div className="flex items-center gap-2 text-sm">
            <span className="size-6 shrink-0 rounded border" style={chip(layer.rgba)} />
            <span className="font-mono text-xs">{describeRgba(layer.rgba)}</span>
            {now !== undefined && (
              <span className={cn("ml-auto", now < 4.5 && "font-semibold text-destructive")} title="Contrast of the text here: 4.5 is good, 3 is enough for icons and large text">
                contrast {now.toFixed(1)}
              </span>
            )}
          </div>

          <div
            className="flex flex-col gap-2"
            // Capture: before the picker changes the color.
            onPointerDownCapture={props.onStart}
            // Typing a value is one step, each arrow key on a slider is its own.
            onFocusCapture={(e) => e.target instanceof HTMLTextAreaElement && props.onStart()}
            onKeyDownCapture={(e) => !e.repeat && !(e.target instanceof HTMLTextAreaElement) && props.onStart()}
          >
            <ColorPicker
              // The strength it remembers belongs to one color.
              key={`${layer.token} ${scope}`}
              paint={paint}
              opacity={opacity}
              hues={palette.hues}
              bases={palette.bases}
              contrastWith={contrastWith && ((c) => contrastWith(fade(c, opacity)))}
              onPaint={setPaint}
              onOpacity={(o) => props.onChange(withOpacity(color, o))}
            />
            {canChangeAll && props.isBase && opacity < 100 && (
              <p className="text-xs font-semibold">Everything made from this color is see-through now too.</p>
            )}
            <textarea
              aria-label="CSS value"
              rows={1}
              spellCheck={false}
              title="Also takes colors such as #f99003 or rgb(249 144 3)"
              className={cn("field-sizing-content w-full resize-none rounded-md border bg-background px-2 py-1 font-mono text-xs", !CSS.supports("color", value) && "text-destructive")}
              value={value}
              onChange={(e) => props.onChange(e.target.value.replace(/\s+/g, " "))}
            />
            <RgbToOklch text={color} onConvert={(v) => props.onChange(withOpacity(formatOklch(v), opacity))} />
          </div>

          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => props.own.add(toOwnColor(paint, Math.round((opacity * computed[3]) / 255), palette.hues))}>
              Keep in my colors
            </Button>
            <Button size="sm" variant="outline" disabled={!props.isEdited} onClick={props.onReset}>Reset this color</Button>
          </div>

          <div className="flex flex-col gap-2" onPointerLeave={() => props.onPreview(null)}>
            {palette.groups.map((group) => (
              <Swatches key={group.id} group={group} opacity={opacity} contrastWith={contrastWith} {...props} />
            ))}
            {opacity < 100 && <p className="text-xs text-muted-foreground">Solid colors get the opacity set above ({opacity}%).</p>}
            {contrastWith && <p className="text-xs text-muted-foreground">Dots: the text here would be hard to read (contrast below 4.5).</p>}
          </div>
        </>
      )}
    </section>
  );
}

/** The contrast at the picked point if the layer had another color; undefined where it has no effect. */
function contrastFor(layers: Layer[], layer: Layer, scope: Scope, page?: Rgba) {
  const text = layers.find((l) => l.kind === "text");
  if (!text || layer.kind === "border" || !page) return undefined;
  const fills = layers.filter((l) => l.kind === "fill");
  if (!fills.length) return undefined;
  const changes = (l: Layer) => l === layer || (scope === "everywhere" && l.token === layer.token);
  return (color: Rgba) =>
    layer.kind === "text"
      ? contrastOn(color, [...fills.map((l) => l.rgba), page])
      : contrastOn(text.rgba, [...fills.map((l) => (changes(l) ? color : l.rgba)), page]);
}

type SwatchesProps = Pick<ColorPanelProps, "palette" | "value" | "layer" | "own" | "onPreview" | "onChange" | "onStart"> & {
  group: SwatchGroup;
  opacity: number;
  contrastWith?: (color: Rgba) => number;
};

function Swatches({ group, opacity, palette, value, layer, own, contrastWith, onPreview, onChange, onStart }: SwatchesProps) {
  const { color: currentColor } = splitOpacity(value);
  const swatches: { value: string; color: Rgba; labels: string[]; values: string[] }[] = [];
  for (const swatch of group.swatches) {
    const color = palette.colors[swatch.value];
    if (!color) continue;
    // Many variables have the same color: one swatch for all of them.
    const twin = !group.columns && swatches.find((s) => isSameRgba(s.color, color));
    if (twin) {
      twin.labels.push(swatch.label);
      twin.values.push(swatch.value);
    } else swatches.push({ value: swatch.value, color, labels: [swatch.label], values: [swatch.value] });
  }
  if (!swatches.length) return null;
  return (
    <div>
      <h3 className="mb-1 text-xs text-muted-foreground">{group.title}</h3>
      <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${group.columns ?? 13}, 1fr)` }}>
        {swatches.map((swatch) => {
          // One that is see-through itself is used as it is.
          const isSolid = swatch.color[3] === 255;
          const result = isSolid ? fade(swatch.color, opacity) : swatch.color;
          const contrast = contrastWith?.(result);
          const isCurrent = swatch.values.includes(value) || (isSolid && swatch.values.includes(currentColor));
          const label = [
            swatch.labels.join(", "),
            describeRgba(swatch.color),
            contrast !== undefined && `contrast ${contrast.toFixed(1)}`,
          ].filter(Boolean).join(" · ");
          const apply = isSolid ? withOpacity(swatch.value, opacity) : swatch.value;
          return (
            <span key={swatch.value} className="group relative aspect-square">
              <button
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={isCurrent}
                style={chip(swatch.color)}
                className={cn(
                  "relative block size-full cursor-pointer rounded border border-black/20 outline-offset-1 hover:z-10 hover:scale-125",
                  isCurrent ? "z-10 outline-3 outline-[#2563eb]" : isSameRgba(result, layer.rgba) && "z-10 outline-2 outline-dashed outline-[#2563eb]",
                )}
                onPointerEnter={() => onPreview(apply)}
                onClick={() => {
                  onStart();
                  // The variable itself where there is a choice, not one that happens to look the same.
                  onChange(isCurrent ? value : apply);
                }}
              >
                {contrast !== undefined && contrast < 4.5 && (
                  <span className="absolute right-0.5 bottom-0.5 size-1.5 rounded-full bg-[#dc2626] ring-1 ring-white" />
                )}
              </button>
              {group.id === "own" && (
                <button
                  type="button"
                  aria-label={`Remove ${label}`}
                  className="absolute -top-2 -right-2 z-20 hidden size-4 cursor-pointer items-center justify-center rounded-full border bg-background text-xs leading-none group-focus-within:flex group-hover:flex"
                  onClick={() => {
                    onPreview(null);
                    own.remove(swatch.value);
                  }}
                >
                  ×
                </button>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}
