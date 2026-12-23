import { useLingui } from "@lingui/react/macro";

import { cn } from "~/lib/utils";
import { metronomeBeatNote, metronomeBeatsPerBar } from "src/lib/time-signature";
import NoteGlyph from "~/components/NoteGlyph";
import { useMetronome } from "../hooks/useMetronome";

interface TempoMetaProps {
  tempo?: number;
  timeSignature?: string;
  className?: string;
}

const SWING_DEG = 24;

/**
 * A metronome drawn in Lucide's style (24px grid, 2px round strokes; Lucide has
 * none). While playing, the arm swings so it reaches each side exactly on a
 * click, and the weight fills on the first beat of a bar.
 */
function MetronomeIcon({
  beatCount,
  accent,
  beatSeconds,
}: {
  beatCount: number | null;
  accent: boolean;
  beatSeconds: number;
}) {
  // On click n the arm sets off towards the side it reaches on click n + 1.
  const angle = beatCount === null ? 0 : beatCount % 2 === 0 ? SWING_DEG : -SWING_DEG;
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
        style={{
          transform: `rotate(${angle}deg)`,
          transformOrigin: "12px 15px",
          transitionDuration: beatCount === null ? "150ms" : `${beatSeconds}s`,
        }}
        className="transition-transform ease-in-out motion-reduce:transition-none"
      >
        <path d="M12 15V5" />
        <circle cx="12" cy="8.5" r="1.5" fill={accent ? "currentColor" : "none"} />
      </g>
    </svg>
  );
}

/**
 * "♩ = 96 · 3/4" in the song heading; the note is the beat the tempo counts
 * (a dotted quarter in 6/8). Clicking the tempo toggles a click
 * metronome at that tempo, accenting the first beat of each bar.
 */
const TempoMeta: React.FC<TempoMetaProps> = ({ tempo, timeSignature, className }) => {
  const { t } = useLingui();
  const beatsPerBar = metronomeBeatsPerBar(timeSignature);
  const metronome = useMetronome(tempo, beatsPerBar);
  if (!tempo && !timeSignature) return null;
  const beat = metronome.playing ? metronome.beat : null;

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
        beatCount={beat?.count ?? null}
        accent={!!beat && beatsPerBar > 1 && beat.index === 0}
        beatSeconds={60 / tempo}
      />
    </button>
  );
};

export default TempoMeta;
