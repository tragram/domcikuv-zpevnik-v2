/**
 * A color field, hue and opacity. The field goes from gray to the strongest
 * color that sRGB has at each lightness, so every point of it is a real color.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { baseOf, formatOklch, hueOffset, maxChroma, toAbsoluteHue, toRelativeHue } from "../colors/oklch";
import { OpacitySlider, TrackSlider } from "../colors/OpacitySlider";
import { baseHue, hueOf, turnTo, type Hues, type Paint } from "./paint";
import type { Rgba } from "./rgba";

const COLUMNS = 40;
const ROWS = 27;
const RAINBOW = `linear-gradient(to right, ${Array.from({ length: 25 }, (_, i) => `oklch(0.72 0.13 ${i * 15})`).join(", ")})`;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const round = (v: number) => Math.round(v * 1000) / 1000;

type ColorPickerProps = {
  paint: Paint;
  hues: Hues;
  /** The base colors that its hue may follow. */
  bases: string[];
  /** The contrast of the text at the picked point with a color, given without opacity. */
  contrastWith?: (color: Rgba) => number;
  onPaint: (paint: Paint) => void;
  /** Without it, there is no slider for the opacity. */
  opacity?: number;
  onOpacity?: (opacity: number) => void;
};

export function ColorPicker({ paint, opacity = 100, hues, bases, contrastWith, onPaint, onOpacity }: ColorPickerProps) {
  const hue = hueOf(paint, hues);
  const max = maxChroma(paint.l, hue);
  // White, black and hues that allow less chroma lose what was set before;
  // this brings it back for as long as the color is still the one set here.
  const [last, setLast] = useState<{ result: string; saturation: number; chroma: number } | null>(null);
  const isLast = last?.result === formatOklch(paint);
  const saturation = isLast ? last.saturation : max > 0.001 ? clamp(paint.c / max) : 0;
  const chroma = isLast ? last.chroma : paint.c;
  const set = (next: Paint, kept: { saturation: number; chroma: number }) => {
    setLast({ result: formatOklch(next), ...kept });
    onPaint(next);
  };

  const move = (x: number, y: number) => {
    const l = round(clamp(y));
    const c = Math.floor(clamp(x) * maxChroma(l, hue) * 1000) / 1000;
    set({ ...paint, l, c }, { saturation: clamp(x), chroma: c });
  };
  const turn = (next: Paint) => {
    const limit = maxChroma(next.l, hueOf(next, hues));
    const c = Math.min(chroma, limit);
    set({ ...next, c }, { saturation: limit > 0.001 ? c / limit : saturation, chroma });
  };
  const isFollowing = hueOffset(paint.h) !== undefined;

  return (
    <div className="flex flex-col gap-2">
      <Field hue={hue} x={saturation} y={paint.l} color={formatOklch({ ...paint, from: "", h: String(hue) })} contrastWith={contrastWith} onMove={move} />
      <TrackSlider label="Hue" value={Math.round(hue) % 360} max={359} track={RAINBOW} onChange={(degrees) => turn(turnTo(paint, degrees, hues))} note={`${Math.round(hue) % 360}°`}>
        <div className="relative mx-2 h-3">
          {bases.map((base) => (
            <button
              key={base}
              type="button"
              aria-label={`The hue of ${base}`}
              title={`The hue of ${base}`}
              className="absolute -translate-x-1/2 cursor-pointer px-1 text-[0.6rem] leading-3 hover:scale-150"
              style={{ left: `${(baseHue(hues, base) / 359) * 100}%` }}
              onClick={() => turn({ ...paint, from: `from var(${base}) `, h: "h" })}
            >
              ▲
            </button>
          ))}
        </div>
      </TrackSlider>
      {onOpacity && <OpacitySlider opacity={opacity} color={formatOklch({ ...paint, from: "", h: String(hue) })} onChange={onOpacity} />}
      {bases.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground" title="Then it goes with the colors of songs from other websites too">
          <input
            type="checkbox"
            checked={isFollowing}
            onChange={(e) => {
              const brandHue = baseHue(hues, baseOf(paint));
              onPaint({ ...(e.target.checked ? toRelativeHue : toAbsoluteHue)(paint, brandHue), c: paint.c });
            }}
            className="accent-primary"
          />
          The hue changes with {isFollowing ? baseOf(paint) : "--brand"}
        </label>
      )}
    </div>
  );
}

type FieldProps = {
  hue: number;
  /** From gray to strong, and from black to white, 0 to 1. */
  x: number;
  y: number;
  color: string;
  contrastWith?: (color: Rgba) => number;
  onMove: (x: number, y: number) => void;
};

function Field({ hue, x, y, color, contrastWith, onMove }: FieldProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) draw(canvas.current, hue, contrastWith);
  }, [hue, contrastWith]);

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    onMove((event.clientX - box.left) / box.width, 1 - (event.clientY - box.top) / box.height);
  };
  const step = (event: KeyboardEvent) => {
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key] ?? [0, 0];
    if (!dx && !dy) return;
    event.preventDefault();
    const size = event.shiftKey ? 0.05 : 0.01;
    onMove(x + dx * size, y + dy * size);
  };
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Lightness and strength"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(y * 100)}
      aria-valuetext={`${Math.round(y * 100)}% light, ${Math.round(x * 100)}% strong`}
      className="relative h-28 cursor-crosshair touch-none rounded-md border border-black/20"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        follow(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && follow(e)}
      onKeyDown={step}
    >
      <canvas ref={canvas} width={640} height={224} className="size-full rounded-[inherit]" />
      <span
        className="pointer-events-none absolute size-4 -translate-1/2 rounded-full border-3 border-white shadow-[0_0_0_1px_#000a]"
        style={{ left: `${x * 100}%`, top: `${(1 - y) * 100}%`, background: color }}
      />
    </div>
  );
}

function draw(canvas: HTMLCanvasElement, hue: number, contrastWith?: (color: Rgba) => number) {
  // One pixel per color, enlarged smoothly.
  const small = document.createElement("canvas");
  small.width = COLUMNS;
  small.height = ROWS;
  const pixels = small.getContext("2d", { willReadFrequently: true })!;
  for (let row = 0; row < ROWS; row++) {
    const l = 1 - row / (ROWS - 1);
    const max = maxChroma(l, hue);
    for (let column = 0; column < COLUMNS; column++) {
      pixels.fillStyle = `oklch(${l} ${(max * column) / (COLUMNS - 1)} ${hue})`;
      pixels.fillRect(column, row, 1, 1);
    }
  }
  const context = canvas.getContext("2d")!;
  const { width, height } = canvas;
  context.imageSmoothingQuality = "high";
  // From the middle of the outer pixels, so that the edges of the field are exact.
  context.drawImage(small, 0.5, 0.5, COLUMNS - 1, ROWS - 1, 0, 0, width, height);
  if (!contrastWith) return;
  const { data } = pixels.getImageData(0, 0, COLUMNS, ROWS);
  for (let row = 1; row < ROWS; row += 2) {
    for (let column = 1; column < COLUMNS; column += 2) {
      const [r, g, b] = data.subarray((row * COLUMNS + column) * 4);
      if (contrastWith([r, g, b, 255]) >= 4.5) continue;
      context.fillStyle = row > ROWS / 2 ? "#fff9" : "#0007";
      context.beginPath();
      context.arc((column / (COLUMNS - 1)) * width, (row / (ROWS - 1)) * height, 2, 0, 2 * Math.PI);
      context.fill();
    }
  }
}
