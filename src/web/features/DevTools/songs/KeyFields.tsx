import { Button } from "~/components/ui/button";
import { Chip, Percent, ReviewField } from "./ReviewField";
import { isKeyChecked } from "./review-rules";
import type { FieldsProps } from "./SongCard";

export function KeyFields({ item, ...card }: FieldsProps) {
  const detected = item.audio?.detected;
  const checked = isKeyChecked(item);
  const capo = detected?.matchingCapo;
  const keyChanges = card.field("key").value.trim() !== (item.dbKey ?? "");
  return (
    <>
      <div className="flex flex-col gap-2 rounded-md border bg-background p-3">
        {detected?.key ? (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            Recording sounds in <strong>{detected.key}</strong> <Percent value={detected.keyConfidence} />
            <span className="text-muted-foreground">
              Chart: {item.key ?? "no key"}{item.capo ? ` with capo ${item.capo}` : ""} ({detected.keyCheck})
            </span>
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">No key detected for this song.</p>
        )}
        <ReviewField name="key" label="Key" placeholder="Am" saveButton {...card} />
        {keyChanges && item.dbKey && (
          <p className="text-xs text-warning">Pushing a changed key also transposes the chords from {item.dbKey}.</p>
        )}
        <ReviewField name="capo" label="Capo" placeholder="none" saveButton {...card}>
          {typeof capo === "number" && capo !== (item.capo ?? 0) && (
            <Chip title="With this capo the chart sounds like the recording" onClick={() => card.fill({ capo: String(capo) })}>
              {capo ? `capo ${capo}` : "no capo"} matches
            </Chip>
          )}
        </ReviewField>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            isActive={!checked}
            disabled={card.locked}
            onClick={() => card.edit({ field: "keyChecked", saved: !checked })}
          >
            {checked ? "Review again" : "Fine as is"}
          </Button>
          <span className="text-xs text-muted-foreground">
            {checked ? "✓ key and capo checked" : "Marks the stored key and capo as checked. Nothing is pushed."}
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <ReviewField name="youtube" label="Video" placeholder="YouTube link or id, empty = no video" className="w-72" saveButton {...card} />
        {item.candidate ? (
          <p className="text-xs text-muted-foreground">Found by search: {item.candidate.title} ({item.candidate.channelTitle})</p>
        ) : (
          item.searched && <p className="text-xs text-muted-foreground">The search found no video.</p>
        )}
      </div>
    </>
  );
}
