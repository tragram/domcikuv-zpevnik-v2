import { useLingui } from "@lingui/react/macro";

import type { BeatNote } from "src/lib/time-signature";
import { cn } from "~/lib/utils";

interface NoteGlyphProps {
  note: BeatNote;
  className?: string;
}

const STROKE = 1.4;
const STEM_X = 8.7;

/**
 * A note symbol (whole to thirty-second, optionally dotted), drawn rather than
 * typed: music-symbol characters are missing from most fonts beyond ♩ and ♪.
 */
export default function NoteGlyph({ note, className }: NoteGlyphProps) {
  const { t } = useLingui();
  const { value, dotted } = note;
  const flags = value >= 8 ? Math.round(Math.log2(value)) - 2 : 0;

  let name: string;
  if (value === 4) name = dotted ? t`dotted quarter note` : t`quarter note`;
  else if (value === 8) name = dotted ? t`dotted eighth note` : t`eighth note`;
  else if (value === 2) name = dotted ? t`dotted half note` : t`half note`;
  else name = t`1/${value} note`;

  // Fixed-width box with the note flush right, so whatever follows sits at
  // the same distance from every note (plain, flagged or dotted).
  const right = dotted ? 14.6 : flags ? 13.2 : 10;
  return (
    <svg
      viewBox={`${right - 16} 0 16 24`}
      role="img"
      aria-label={name}
      className={cn("h-[1.5em] w-auto shrink-0", className)}
    >
      <title>{name}</title>
      <ellipse
        cx="5.5"
        cy="19"
        rx="3.9"
        ry="2.8"
        transform="rotate(-25 5.5 19)"
        fill={value >= 4 ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={value >= 4 ? 0 : STROKE}
      />
      {value >= 2 && (
        <line x1={STEM_X} y1="18.5" x2={STEM_X} y2="2" stroke="currentColor" strokeWidth={STROKE} />
      )}
      {Array.from({ length: flags }, (_, i) => {
        const y = 2 + i * 4;
        return (
          <path
            key={i}
            d={`M${STEM_X} ${y} C ${STEM_X + 0.3} ${y + 3} ${STEM_X + 5.2} ${y + 4.2} ${STEM_X + 3.6} ${y + 9}`}
            fill="none"
            stroke="currentColor"
            strokeWidth={STROKE}
            strokeLinecap="round"
          />
        );
      })}
      {dotted && <circle cx="13.2" cy="19" r="1.3" fill="currentColor" />}
    </svg>
  );
}
