import { useLingui } from "@lingui/react/macro";
import { RotateCcw } from "lucide-react";
import type { KeyboardEvent } from "react";
import FancySwitch, { SwitchAction } from "~/components/FancySwitch";
import { CompactItem } from "~/components/RichDropdown";
import { ToolbarMenu } from "~/components/ToolbarMenu";
import { DropdownMenuItem, DropdownMenuSeparator } from "~/components/ui/dropdown-menu";
import { writeNote } from "src/lib/chords";
import { Key, KeyMode, Note } from "src/lib/musicTypes";
import { cn } from "~/lib/utils";
import type { SongTranspose } from "../hooks/songTransposeMath";
import { useViewSettingsStore } from "../hooks/viewSettingsStore";

/**
 * The names of all keys from C, in the mode of the song. The index is the distance from C in
 * semitones, as in soundingKeyIndex.
 */
const useKeyNames = (songKey: Key | undefined) => {
  const notation = useViewSettingsStore((state) => state.chords.czechChordNames) ? "czech" : "english";
  const mode = songKey?.mode ?? KeyMode.Major;
  return Array.from({ length: 12 }, (_, semitones) =>
    writeNote(new Key(Note.fromValue(semitones), mode).tonic, notation) + (mode === KeyMode.Minor ? "m" : ""));
};

type KeyProps = Pick<
  SongTranspose,
  "effectiveKey" | "soundingKeyIndex" | "setSoundingKeyIndex" | "canResetKeyAndCapo" | "resetKeyAndCapo"
>;

/** All keys at once, where there is room for them. */
export const KeyRow: React.FC<KeyProps> = ({
  effectiveKey,
  soundingKeyIndex,
  setSoundingKeyIndex,
  canResetKeyAndCapo,
  resetKeyAndCapo,
}) => {
  const { t } = useLingui();
  const keyNames = useKeyNames(effectiveKey);
  return (
    <FancySwitch
      options={keyNames.map((label, value) => ({ label, value }))}
      selectedOption={soundingKeyIndex}
      setSelectedOption={setSoundingKeyIndex}
      // The names of minor keys are longer, and the row should fit in the same space.
      optionClassName={effectiveKey?.mode === KeyMode.Minor ? "px-2" : undefined}
    >
      <SwitchAction
        onClick={resetKeyAndCapo}
        disabled={!canResetKeyAndCapo}
        title={
          canResetKeyAndCapo
            ? t`Reset key and capo to the original song settings`
            : t`Key and capo are already at their original settings`
        }
        aria-label={t`Reset key and capo to original values`}
      >
        <RotateCcw className="size-4" />
      </SwitchAction>
    </FancySwitch>
  );
};

/** The keys are in a grid, so the arrows to the sides work too. */
function focusNextKey(event: KeyboardEvent<HTMLElement>) {
  const key = event.currentTarget;
  const next =
    event.key === "ArrowRight" ? key.nextElementSibling
    : event.key === "ArrowLeft" ? key.previousElementSibling
    : null;
  if (next instanceof HTMLElement) next.focus();
}

// Widths of the semi-bold letters of the font, for the size 1.
const LETTER_WIDTHS: Record<string, number> = { C: 0.77, D: 0.72, E: 0.53, F: 0.53, G: 0.77, A: 0.72, B: 0.64, H: 0.72, m: 1.05 };
const LETTER_SIZE = 18;
const MINOR_SIZE = 9;

/**
 * The key as an icon: the accidental is above the "m", so that F#m fits without being
 * smaller. The accidentals are drawn, because the font has only # and b.
 */
const KeyIcon = ({ name }: { name: string }) => {
  const letter = name[0];
  const isMinor = name.endsWith("m");
  const accidental = name[1] === "#" || name[1] === "b" ? name[1] : null;
  const letterWidth = LETTER_WIDTHS[letter] * LETTER_SIZE;
  const signsWidth = isMinor ? LETTER_WIDTHS.m * MINOR_SIZE : accidental ? 5.6 : 0;
  const left = 20 - (letterWidth + signsWidth) / 2;
  const signsLeft = left + letterWidth;
  // The capitals of the font are 0.7 of its size.
  const top = 20 - LETTER_SIZE * 0.35;
  const bottom = 20 + LETTER_SIZE * 0.35;
  return (
    // text-inherit: the menu would give it the muted color of its icons.
    <svg viewBox="0 0 40 40" className="size-full text-inherit" fill="currentColor" fontWeight={600} aria-hidden="true">
      <text x={left} y={bottom} fontSize={LETTER_SIZE}>{letter}</text>
      {accidental && (
        <path
          transform={`translate(${signsLeft + 0.8} ${top - 1.2}) scale(0.82)`}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          d={accidental === "#" ? "M1.7 1.2V8.8M4.3.4V8M0 3.7 6 2.3M0 6.9 6 5.5" : "M.7 0V8.3C3 7.3 4.8 5.9 4.4 4.5 4 3.2 2 3.4.7 4.8"}
        />
      )}
      {isMinor && <text x={signsLeft} y={bottom + 1} fontSize={MINOR_SIZE}>m</text>}
    </svg>
  );
};

/**
 * The keys in a menu. It is as low as possible, with the reset beside the heading: the
 * chords of the song change behind it, so they should stay visible.
 */
export const KeyMenu: React.FC<KeyProps> = ({
  effectiveKey,
  soundingKeyIndex,
  setSoundingKeyIndex,
  canResetKeyAndCapo,
  resetKeyAndCapo,
}) => {
  const { t } = useLingui();
  const keyNames = useKeyNames(effectiveKey);
  const key = keyNames[soundingKeyIndex];
  return (
    <ToolbarMenu
      icon={<span className="size-10"><KeyIcon name={key} /></span>}
      label={t`Song key: ${key}`}
    >
      <div className="relative">
        <CompactItem.Header>{t`Song key`}</CompactItem.Header>
        <DropdownMenuSeparator />
        <div className="grid grid-cols-6 justify-items-center gap-y-1.5 py-1" role="group" aria-label={t`Song key`}>
          {keyNames.map((name, index) => (
            <DropdownMenuItem
              key={name}
              role="menuitemradio"
              aria-checked={soundingKeyIndex === index}
              aria-label={name}
              textValue={name}
              onKeyDown={focusNextKey}
              onSelect={(e) => {
                e.preventDefault();
                setSoundingKeyIndex(index);
              }}
              className="size-9 cursor-pointer rounded-full p-0 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {/* Its own element, because the color of the row under the pointer would cover it. */}
              <span
                className={cn(
                  "flex size-full items-center justify-center rounded-full",
                  soundingKeyIndex === index &&
                    "bg-brand text-foreground dark:text-background hc:bg-primary hc:text-primary-foreground",
                )}
              >
                <KeyIcon name={name} />
              </span>
            </DropdownMenuItem>
          ))}
        </div>
        <DropdownMenuItem
          disabled={!canResetKeyAndCapo}
          onSelect={(e) => {
            e.preventDefault();
            resetKeyAndCapo();
          }}
          title={t`Reset key & capo`}
          className="absolute top-0.5 right-0 cursor-pointer gap-1 px-2 py-1 text-xs text-primary"
        >
          <RotateCcw className="size-3.5 text-primary" />
          {t`Reset`}
        </DropdownMenuItem>
      </div>
    </ToolbarMenu>
  );
};
