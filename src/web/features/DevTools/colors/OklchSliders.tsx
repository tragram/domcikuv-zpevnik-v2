/** Lightness, chroma and hue sliders for an OKLCH value. */
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { baseOf, formatHueOffset, formatOklch, hueOffset, maxChroma, resolveHue, rgbToOklch, toAbsoluteHue, toRelativeHue, type Oklch } from "./oklch";

/** Offers the OKLCH value of a color typed or pasted as RGB; shown only for those. */
export function RgbToOklch({ text, onConvert }: { text: string; onConvert: (value: Oklch) => void }) {
  const value = rgbToOklch(text);
  if (!value) return null;
  return (
    <Button size="sm" variant="outline" className="self-start font-mono text-xs" onClick={() => onConvert(value)}>
      → {formatOklch(value)}
    </Button>
  );
}

type OklchSlidersProps = {
  value: Oklch;
  /** The hue relative ones start from (see baseOf); left out for the brand itself. */
  brandHue?: number;
  limitSrgb: boolean;
  onChange: (v: Oklch) => void;
};

export function OklchSliders({ value, brandHue, limitSrgb, onChange }: OklchSlidersProps) {
  const hue = resolveHue(value.h, brandHue ?? 0);
  const offset = hueOffset(value.h);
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
  const slider = (label: string, v: number, [min, sliderMax]: [number, number], step: number, set: (n: number) => void, note = "") => (
    <label className="flex items-center gap-2 font-mono text-xs">
      <span className="w-3">{label}</span>
      <input type="range" min={min} max={sliderMax} step={step} value={v} onChange={(e) => set(+e.target.value)} className="min-w-0 flex-1 accent-(--primary)" />
      <span className="w-24 text-right">
        {+v.toFixed(4)}
        <span className="text-muted-foreground">{note}</span>
      </span>
    </label>
  );
  return (
    <div className="flex flex-col gap-1">
      {slider("L", value.l, [0, 1], 0.005, (l) => change({ ...value, l }, hue))}
      {value.c !== "c" && slider("C", value.c, [0, 0.37], 0.001, changeChroma, ` / ${max}`)}
      {offset === undefined
        ? slider("H", +value.h, [0, 360], 1, (h) => change({ ...value, h: String(h) }, h))
        : slider(
            "H",
            offset,
            [-180, 180],
            1,
            (o) => change({ ...value, h: formatHueOffset(o) }, (brandHue ?? 0) + o),
            ` → ${Math.round((hue + 360) % 360)}`,
          )}
      {brandHue !== undefined && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={offset !== undefined}
            onChange={(e) => onChange((e.target.checked ? toRelativeHue : toAbsoluteHue)(value, brandHue))}
            className="accent-(--primary)"
          />
          hue relative to {baseOf(value)}
        </label>
      )}
    </div>
  );
}
