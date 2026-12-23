import { Trans, useLingui } from "@lingui/react/macro";
import { Hand } from "lucide-react";
import { useRef, useState } from "react";

import { cn } from "~/lib/utils";
import { addTap, tapTempoBpm } from "src/lib/tap-tempo";
import { METRONOME_MAX_BPM, METRONOME_MIN_BPM } from "../../SongView/hooks/useMetronome";

interface TapTempoProps {
  onTempo: (bpm: string) => void;
  disabled?: boolean;
  /** Whether the song has a video to tap along to. */
  hasVideo?: boolean;
  className?: string;
}

/**
 * A pad for tapping the beat: touch it on a phone, click it or focus it and
 * press any key on a computer. From the third tap on, the measured tempo is
 * written to the Tempo field; a pause of two seconds starts over.
 */
export default function TapTempo({
  onTempo,
  disabled = false,
  hasVideo = false,
  className,
}: TapTempoProps) {
  const { t } = useLingui();
  const runRef = useRef<number[]>([]);
  const [run, setRun] = useState<number[]>([]);
  const [pulse, setPulse] = useState(0);
  const bpm = tapTempoBpm(run);
  const taps = run.length;

  function tap() {
    const next = addTap(runRef.current, performance.now());
    runRef.current = next;
    setRun(next);
    setPulse((p) => p + 1);
    const measured = tapTempoBpm(next);
    if (measured && measured >= METRONOME_MIN_BPM && measured <= METRONOME_MAX_BPM) {
      onTempo(String(Math.round(measured)));
    }
  }

  function reset() {
    runRef.current = [];
    setRun([]);
  }

  return (
    <div className={className}>
      <button
        type="button"
        disabled={disabled}
        aria-label={t`Tap tempo: tap repeatedly to the beat to set the tempo`}
        // Pointer-down, not click: a click fires on release and, on touch, late.
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault(); // keep focus behaviour from eating fast taps
          event.currentTarget.focus();
          tap();
        }}
        onKeyDown={(event) => {
          if (event.key === "Tab" || event.ctrlKey || event.metaKey || event.altKey) return;
          event.preventDefault(); // Space/Enter would also "click"
          if (event.repeat) return;
          if (event.key === "Escape") reset();
          else tap();
        }}
        className={cn(
          "group flex min-h-11 w-full touch-manipulation select-none flex-col items-center justify-center gap-0.5 rounded-lg py-2 border border-dashed border-input bg-card px-3 text-sm text-muted-foreground",
          "focus:border-solid focus:border-primary focus:outline-none enabled:cursor-pointer enabled:hover:border-foreground/60 disabled:opacity-50",
        )}
      >
        <span className="flex items-center gap-2">
          <Hand
            aria-hidden
            // Re-mounted per tap so the press animation replays.
            key={pulse}
            className={cn("size-4 shrink-0", pulse > 0 && "motion-safe:animate-[tap-press_120ms_ease-out]")}
          />
          <span aria-live="polite" className="tabular-nums">
            {bpm ? (
              <>
                <span className="font-semibold text-foreground">{Math.round(bpm)} BPM</span>
                {" · "}
                <Trans>{taps} taps</Trans>
              </>
            ) : run.length > 0 ? (
              <Trans>Keep tapping…</Trans>
            ) : (
              <Trans>Tap tempo</Trans>
            )}
          </span>
        </span>
        {/* Collapsed to the title until the pad is clicked (focused). */}
        <span className="hidden text-xs text-muted-foreground/80 group-focus:block">
          {hasVideo ? (
            <Trans>Tap here, or click and press any key, to the beat · Esc resets · play the video below</Trans>
          ) : (
            <Trans>Tap here, or click and press any key, to the beat · Esc resets</Trans>
          )}
        </span>
      </button>
    </div>
  );
}
