import { useLingui } from "@lingui/react/macro";
import { parseTags, SONG_TAGS, type SongTag } from "src/lib/song-tags";
import { joinList } from "src/lib/text-list";
import { Button } from "~/components/ui/button";
import { songTagLabels } from "~/lib/song-tag-labels";
import MetadataField from "./MetadataField";

interface TagsFieldProps {
  /** All tags in one text, see src/lib/song-tags.ts. */
  value: string | null | undefined;
  onChange: (value: string) => void;
  modified: boolean;
  error?: string;
  disabled: boolean;
}

/** All tags at once; a click turns a tag on or off. */
export function TagsField({ value, onChange, modified, error, disabled }: TagsFieldProps) {
  const { t } = useLingui();
  const selected = parseTags(value);
  // Always in the order of SONG_TAGS, so the order of clicks is not an edit.
  const toggle = (tag: SongTag) =>
    onChange(joinList(SONG_TAGS.filter((other) => (other === tag) !== selected.includes(other))));

  return (
    <MetadataField
      label={t`Tags`}
      modified={modified}
      error={error}
      disabled={disabled}
      onChange={onChange}
      renderInput={({ id }) => (
        <div id={id} role="group" aria-label={t`Tags`} className="grid grid-cols-3 gap-1">
          {SONG_TAGS.map((tag) => (
            <Button
              key={tag}
              type="button"
              size="sm"
              isActive={selected.includes(tag)}
              aria-pressed={selected.includes(tag)}
              disabled={disabled}
              className="h-7 border border-border px-1 text-xs pointer-coarse:h-8"
              onClick={() => toggle(tag)}
            >
              {t(songTagLabels[tag])}
            </Button>
          ))}
        </div>
      )}
    />
  );
}
