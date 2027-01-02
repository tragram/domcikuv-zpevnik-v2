import { useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import { controlFrame } from "./ui/button";

export interface Option<T extends string | number = string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

interface FancySwitchProps<T extends string | number> {
  options: Option<T>[];
  /** Nothing is highlighted while it is not one of the options. */
  selectedOption: T;
  setSelectedOption: (value: T) => void;
  /** For options with an icon: hides the labels where there is no room for them. */
  labelClassName?: string;
  /** Such as less padding for many options. */
  optionClassName?: string;
  /** Buttons after the options (SwitchAction). */
  children?: ReactNode;
}

const EASING = "cubic-bezier(0.23, 1, 0.32, 1)";
// The background is cut at the end where the pill is, once the pill has arrived. Each end
// delays only its own edge: the one that the pill leaves has to be whole again at once.
const cutLeft = cn(
  "before:left-5 before:rounded-l-none starting:before:left-0 starting:before:rounded-full",
  "before:transition-[left,border-top-left-radius,border-bottom-left-radius] before:duration-0 before:delay-500",
);
const cutRight = cn(
  "before:right-5 before:rounded-r-none starting:before:right-0 starting:before:rounded-full",
  "before:transition-[right,border-top-right-radius,border-bottom-right-radius] before:duration-0 before:delay-500",
);

/** Slides the pill to its place from `left`, where it had `width`. */
function slidePill(pill: HTMLElement, left: number, width: number) {
  const to = pill.getBoundingClientRect();
  const slide = pill.animate(
    [
      { transform: `translateX(${left - to.left}px)`, width: `${width}px` },
      { transform: "none", width: "100%" },
    ],
    { duration: 300, easing: EASING },
  );
  // The click may be slow to show, such as when it sorts all songs. The slide
  // waits for that, or most of it would be over by the first picture.
  slide.pause();
  requestAnimationFrame(() => requestAnimationFrame(() => slide.play()));
}

// The hover color is a smaller pill, clear of the edges and of the selected option.
const buttonClassName = cn(
  "relative flex shrink-0 cursor-pointer items-center justify-center rounded-full whitespace-nowrap transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-current",
  "before:absolute before:inset-1 before:rounded-full before:transition-colors before:duration-200 not-aria-pressed:enabled:hover:before:bg-control-foreground/15",
);

/** A button at the end of a switch that does something, such as resetting it. */
export const SwitchAction = ({ className, ...props }: ComponentProps<"button">) => (
  <button type="button" className={cn(buttonClassName, "w-10 disabled:cursor-not-allowed disabled:opacity-35", className)} {...props} />
);

/**
 * Options of which one is on, for the toolbars. The pill is inside the selected
 * option, so its place needs no measuring: it stays right when fonts load or the
 * window changes. It slides in from the start when the switch appears, and after a click.
 */
export default function FancySwitch<T extends string | number>({
  options,
  selectedOption,
  setSelectedOption,
  labelClassName,
  optionClassName,
  children,
}: FancySwitchProps<T>) {
  const pill = useRef<HTMLSpanElement>(null);
  // Where the pill was at the last click, also if it was still sliding.
  const clicked = useRef<{ from: DOMRect; time: number } | null>(null);

  useLayoutEffect(() => {
    const last = clicked.current;
    clicked.current = null;
    // Saving to the songbook may delay the change a little. Later ones have another cause.
    if (!pill.current || !last || performance.now() - last.time > 500) return;
    slidePill(pill.current, last.from.left, last.from.width);
  }, [selectedOption]);

  // On load: from outside the switch, which clips it. Only a transform, which the browser can
  // animate while the page is busy loading; with the width, it would stutter.
  useLayoutEffect(() => {
    const button = pill.current?.parentElement;
    const box = button?.parentElement;
    if (!pill.current || !button || !box) return;
    const slide = pill.current.animate(
      [{ transform: `translateX(${-button.offsetLeft - button.offsetWidth}px)` }, { transform: "none" }],
      { duration: 500, easing: EASING },
    );
    // Not for longer: the clipped edge would show as a thin line around the pill.
    const clip = box.animate({ overflow: ["clip", "clip"] }, 500);
    return () => {
      slide.cancel();
      clip.cancel();
    };
  }, []);

  return (
    <div
      className={cn(
        "relative isolate flex h-10 w-fit select-none rounded-full text-sm font-bold text-control-foreground",
        // The background. Not under a pill at the end, where it would show as a thin line
        // along the curve.
        "before:absolute before:inset-0 before:-z-10 before:rounded-full before:bg-control",
        selectedOption === options[0]?.value && cutLeft,
        !children && selectedOption === options[options.length - 1]?.value && cutRight,
        controlFrame,
      )}
      onClickCapture={() => {
        const from = pill.current?.getBoundingClientRect();
        clicked.current = from ? { from, time: performance.now() } : null;
      }}
    >
      {options.map(({ value, label, icon }) => {
        const isSelected = value === selectedOption;
        return (
          <button
            key={value}
            type="button"
            aria-label={label}
            aria-pressed={isSelected}
            title={icon ? label : undefined}
            onClick={() => setSelectedOption(value)}
            className={cn(buttonClassName, "px-4 max-[350px]:px-3", optionClassName, isSelected && "text-foreground dark:text-background hc:text-primary-foreground")}
          >
            {/* The colors of a button that is on (button.tsx). In light high contrast it joins the frame, which has the same color. */}
            {isSelected && <span ref={pill} aria-hidden="true" className="absolute inset-0 rounded-full bg-brand hc:-inset-px hc:bg-primary dark:hc:inset-0" />}
            <span className="relative z-10 flex items-center gap-2">
              {icon}
              <span className={labelClassName}>{label}</span>
            </span>
          </button>
        );
      })}
      {children}
    </div>
  );
}
