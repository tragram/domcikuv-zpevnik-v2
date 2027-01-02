import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { guessArtists, normalizeName } from "src/lib/artists";
import { joinList, splitList } from "src/lib/text-list";
import { Button } from "~/components/ui/button";
import type { EditorCatalogIndex } from "../editor-catalog";
import MetadataField from "./MetadataField";

interface ArtistFieldsProps {
  /** All artists in one text, see src/lib/artists.ts. */
  value: string;
  onChange: (value: string) => void;
  catalogIndex: EditorCatalogIndex;
  placeholder: string;
  modified: boolean;
  error?: string;
  disabled: boolean;
}

type Row = { id: number; text: string };

let nextRowId = 0;
const toRows = (texts: string[]): Row[] =>
  (texts.length ? texts : [""]).map((text) => ({ id: nextRowId++, text }));
const joinRows = (rows: Row[]) => joinList(rows.map((row) => row.text));

/** One input per artist. Empty rows exist only here, never in the value. */
export function ArtistFields({ value, onChange, catalogIndex, placeholder, modified, error, disabled }: ArtistFieldsProps) {
  const { t } = useLingui();
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const [rows, setRows] = useState(() => toRows(splitList(value)));
  const [addedRowId, setAddedRowId] = useState<number>();
  const [focusedRowId, setFocusedRowId] = useState<number>();
  // The value also changes from outside, e.g. by an upload or a reload.
  if (joinRows(rows) !== joinList(splitList(value))) setRows(toRows(splitList(value)));

  function update(next: Row[]) {
    setRows(next);
    onChange(joinRows(next));
  }

  /** Puts the names in place of one row. */
  function replaceRow(id: number, names: string[]) {
    const [first, ...others] = names;
    const added = others.length ? toRows(others) : [];
    update(rows.flatMap((row) => (row.id === id ? [{ id, text: first }, ...added] : [row])));
    if (added.length) setAddedRowId(added[added.length - 1].id);
  }

  return (
    <div className="space-y-1">
      {rows.map(({ id, text }, index) => {
        const otherNames = rows.filter((row) => row.id !== id).map((row) => normalizeName(row.text));
        const guessed = disabled || id === focusedRowId
          ? undefined
          : guessArtists(text, catalogIndex.isKnownArtist(text));
        const position = index + 1;
        const names = guessed?.join(" | ");
        return (
          <div key={id} onFocus={(event) => {
            if (event.target instanceof HTMLInputElement) setFocusedRowId(id);
          }} onBlur={() => setFocusedRowId(undefined)}>
            <MetadataField
              label={index === 0 ? t`Artist` : t`Artist ${position}`}
              labelHidden={index > 0}
              value={text}
              onChange={(next) => replaceRow(id, next.split(";"))}
              placeholder={index === 0 ? placeholder : t`Another artist`}
              required={index === 0}
              modified={index === 0 && modified}
              error={index === 0 ? error : undefined}
              disabled={disabled}
              autoFocus={id === addedRowId}
              suggestions={catalogIndex.suggestArtists(text).filter((name) => !otherNames.includes(normalizeName(name)))}
              endButton={rows.length > 1 && !disabled && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={text.trim() ? t`Remove ${text}` : t`Remove this artist`}
                  onClick={() => {
                    update(rows.filter((row) => row.id !== id));
                    addButtonRef.current?.focus();
                  }}
                >
                  <X />
                </Button>
              )}
            />
            {guessed && (
              <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
                <Trans>Several artists?</Trans>
                <Button type="button" variant="link" size="sm" className="h-7 px-1 text-xs" onClick={() => replaceRow(id, guessed)}>
                  <Trans>Split into {names}</Trans>
                </Button>
              </p>
            )}
          </div>
        );
      })}
      {!disabled && (
        <Button
          ref={addButtonRef}
          type="button"
          variant="outline"
          size="sm"
          className="metadata-field-action"
          // A second empty row would have no purpose.
          disabled={rows.some((row) => !row.text.trim())}
          onClick={() => {
            const [added] = toRows([""]);
            setAddedRowId(added.id);
            update([...rows, added]);
          }}
        >
          <Plus /><Trans>Add another artist</Trans>
        </Button>
      )}
    </div>
  );
}
