/** Sliders that show on their track what they do. */
import type { ReactNode } from "react";
import { cn } from "~/lib/utils";
import { CHECKERS } from "../theme/rgba";

const THUMB = [
  "[&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-3 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:shadow-[0_0_0_1px_#000a]",
  "[&::-moz-range-thumb]:size-2.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-3 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-transparent [&::-moz-range-thumb]:shadow-[0_0_0_1px_#000a]",
];

type TrackSliderProps = {
  label: string;
  value: number;
  max: number;
  /** The CSS background of the track. */
  track: string;
  onChange: (value: number) => void;
  /** After the slider: the value as text. */
  note: string;
  children?: ReactNode;
};

export function TrackSlider({ label, value, max, track, onChange, note, children }: TrackSliderProps) {
  return (
    <div className="flex items-start gap-2 text-xs">
      <span className="w-12 shrink-0">{label}</span>
      <div className="relative min-w-0 flex-1">
        <input
          type="range"
          aria-label={label}
          min={0}
          max={max}
          value={value}
          onChange={(e) => onChange(+e.target.value)}
          className={cn("block h-4 w-full cursor-pointer appearance-none rounded-full border border-black/20", THUMB)}
          style={{ background: track }}
        />
        {children}
      </div>
      <span className="w-9 shrink-0 text-right font-mono">{note}</span>
    </div>
  );
}

type OpacitySliderProps = {
  /** In percent. */
  opacity: number;
  /** The color without its opacity. */
  color: string;
  onChange: (opacity: number) => void;
};

export const OpacitySlider = ({ opacity, color, onChange }: OpacitySliderProps) => (
  <TrackSlider
    label="Opacity"
    value={Math.round(opacity)}
    max={100}
    track={`linear-gradient(to right, transparent, ${color}), ${CHECKERS}`}
    onChange={onChange}
    note={`${Math.round(opacity)}%`}
  />
);
