import { useEffect, useRef } from "react";
import { useLingui } from "@lingui/react/macro";

import { cn } from "~/lib/utils";
import {
  metronomeBeatNote,
  metronomeBeatsPerBar,
  metronomeClicksPerBeat,
} from "src/lib/time-signature";
import NoteGlyph from "~/components/NoteGlyph";
import { useMetronome } from "../hooks/useMetronome";
import { metronomeArmAngle } from "../utils/metronomeArm";

interface TempoMetaProps {
  tempo?: number;
  timeSignature?: string;
  className?: string;
}

// How long the arm takes to leave the middle after the click that starts it.
const SWING_OUT_MS = 120;

/**
 * A metronome drawn in Lucide's style (24px grid, 2px round strokes; Lucide has
 * none). While playing, the arm reaches a side exactly on each main beat, and
 * the weight fills on the first beat of a bar. Each frame is drawn from the
 * audio clock, directly to the DOM, so it stays with the sound.
 */
function MetronomeIcon({
  playing,
  beatsPerBar,
  getBeatPosition,
}: {
  playing: boolean;
  beatsPerBar: number;
  getBeatPosition: () => number | null;
}) {
  const armRef = useRef<SVGGElement>(null);
  const weightRef = useRef<SVGCircleElement>(null);

  useEffect(() => {
    const arm = armRef.current;
    const weight = weightRef.current;
    if (!playing || !arm || !weight) return;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    arm.style.transition = "none";
    let frame = 0;
    let firstFrame: number | null = null;
    const draw = (now: number) => {
      firstFrame ??= now;
      const position = getBeatPosition() ?? 0;
      const beat = Math.floor(position);
      // Reduced motion: no swing, just a change of side on each beat.
      // Otherwise the arm sets off at once, without waiting for the first
      // sound, which can be late (audio start-up, Bluetooth).
      const swingOut = Math.min(1, (now - firstFrame) / SWING_OUT_MS);
      const angle = reducedMotion
        ? metronomeArmAngle(beat)
        : metronomeArmAngle(position) * swingOut;
      arm.style.transform = `rotate(${angle}deg)`;
      const accent = beatsPerBar > 1 && beat >= 0 && beat % beatsPerBar === 0;
      weight.setAttribute("fill", accent ? "currentColor" : "none");
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      arm.style.transition = "";
      arm.style.transform = "";
      weight.setAttribute("fill", "none");
    };
  }, [playing, beatsPerBar, getBeatPosition]);

  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-[1.1em] shrink-0 overflow-visible"
    >
      <path d="M9 3h6l4.5 18h-15z" />
      <path d="M6.5 15h11" />
      <g
        ref={armRef}
        style={{ transformOrigin: "12px 15px" }}
        className="transition-transform duration-150 ease-in-out motion-reduce:transition-none"
      >
        <path d="M12 15V5" />
        <circle ref={weightRef} cx="12" cy="8.5" r="1.5" fill="none" />
      </g>
    </svg>
  );
}

/**
 * "♩ = 96 · 3/4" in the song heading; the note is the beat the tempo counts
 * (a dotted quarter in 6/8). Clicking the tempo toggles a click
 * metronome at that tempo, accenting the first beat of each bar (with weak
 * clicks between the beats in 6/8, 2/2 and the like).
 */
const TempoMeta: React.FC<TempoMetaProps> = ({ tempo, timeSignature, className }) => {
  const { t } = useLingui();
  const beatsPerBar = metronomeBeatsPerBar(timeSignature);
  const metronome = useMetronome(tempo, beatsPerBar, metronomeClicksPerBeat(timeSignature));
  if (!tempo && !timeSignature) return null;

  const bpmLabel = tempo ? (
    <span className="inline-flex items-center gap-[0.2em]">
      <NoteGlyph note={metronomeBeatNote(timeSignature)} className="h-[1.3em]" />
      <span aria-hidden>=</span>
      {tempo}
    </span>
  ) : null;
  const text = (
    <>
      {bpmLabel}
      {bpmLabel && timeSignature && <span aria-hidden>·</span>}
      {timeSignature && <span>{timeSignature}</span>}
    </>
  );
  if (!tempo || !metronome.playable) return <span className={cn("inline-flex items-center gap-[0.4em] text-nowrap", className)}>{text}</span>;
  // The whole line toggles the metronome; its icon sits at the end.
  return (
    <button
      type="button"
      onClick={metronome.toggle}
      aria-pressed={metronome.playing}
      aria-label={metronome.playing ? t`Stop metronome` : t`Play metronome at ${tempo} BPM`}
      title={metronome.playing ? t`Stop metronome` : t`Play metronome`}
      className={cn("inline-flex items-center gap-[0.4em] text-nowrap cursor-pointer underline-offset-4 hover:underline", className)}
    >
      {text}
      <MetronomeIcon
        playing={metronome.playing}
        beatsPerBar={beatsPerBar}
        getBeatPosition={metronome.getBeatPosition}
      />
    </button>
  );
};

export default TempoMeta;
