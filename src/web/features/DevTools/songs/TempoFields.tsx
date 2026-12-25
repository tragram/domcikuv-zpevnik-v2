import type { ReactNode } from "react";
import type { ReviewItem } from "src/lib/contracts/song-review";
import { Button } from "~/components/ui/button";
import TapTempo from "~/features/Editor/components/TapTempo";
import { cn } from "~/lib/utils";
import { Chip, Percent, ReviewField } from "./ReviewField";
import type { FieldsProps } from "./SongCard";

const METERS = ["2/4", "3/4", "4/4", "6/8", "12/8", "2/2"];
const LEVEL = { strong: "text-success", good: "text-success", check: "text-warning", weak: "text-destructive" };

export function TempoFields({ item, ...card }: FieldsProps) {
  const scale = (factor: number) => {
    const bpm = Number(card.field("tempo").value);
    if (bpm) card.fill({ tempo: String(Math.round(bpm * factor)) });
  };
  return (
    <>
      <div className="flex flex-col gap-2 rounded-md border bg-background p-3">
        <ReviewField name="tempo" label="Tempo" placeholder="BPM" {...card}>
          <Chip onClick={() => scale(1 / 3)} title="Eighths to dotted quarters">÷3</Chip>
          <Chip onClick={() => scale(1 / 2)}>½</Chip>
          <Chip onClick={() => scale(2)}>2×</Chip>
        </ReviewField>
        <ReviewField name="timeSignature" label="Time" {...card}>
          {METERS.map((meter) => (
            <Chip key={meter} onClick={() => card.fill({ timeSignature: meter })}>{meter}</Chip>
          ))}
        </ReviewField>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" isActive disabled={card.locked} onClick={() => card.save("tempo", "timeSignature")}>
            Save tempo + time
          </Button>
          <span className="text-xs text-muted-foreground">
            Enter saves just that field. In 6/8 and 12/8 the tempo counts dotted quarters.
          </span>
        </div>
      </div>
      <Evidence item={item} fill={card.fill} />
      <TapTempo onTempo={(tempo) => card.fill({ tempo })} />
    </>
  );
}

/** What the tempo and meter could be: opinion, detection, songbpm. */
function Evidence({ item: { audio }, fill }: { item: ReviewItem; fill: FieldsProps["fill"] }) {
  if (!audio) {
    return <p className="text-sm text-muted-foreground">Not analyzed. Tap the tempo, or add a video under Keys & video and analyze it.</p>;
  }
  const { opinion, detected, reference, error } = audio;
  const bpm = detected?.bpm ? Math.round(detected.bpm) : null;
  const time = detected?.timeSignature;
  const both = (tempo: number, timeSignature: string) => (
    <Chip onClick={() => fill({ tempo: String(tempo), timeSignature })} title="Fill tempo and time">
      {timeSignature} at {tempo}
    </Chip>
  );
  const only = (tempo: number, label?: string) => (
    <Chip onClick={() => fill({ tempo: String(tempo) })}>{label ?? tempo}</Chip>
  );
  return (
    <dl className="grid grid-cols-[5.5rem_1fr] items-center gap-x-3 gap-y-2 text-sm">
      {opinion && (
        <Row label="Opinion">
          {both(opinion.tempo, opinion.timeSignature)}
          <span className={cn("text-xs font-semibold", LEVEL[opinion.level])}>{opinion.level}</span>
          <span className="text-xs text-muted-foreground">{opinion.reason}</span>
        </Row>
      )}
      {error && <Row label="Detected"><span className="text-destructive">{error}</span></Row>}
      {bpm && detected?.bpm && (
        <Row label="Detected">
          {only(bpm, `${Math.round(detected.bpm * 10) / 10} BPM`)}
          <Percent value={detected.bpmConfidence} />
          {time && <><Chip onClick={() => fill({ timeSignature: time })}>{time}</Chip><Percent value={detected.meterConfidence} /></>}
          {only(Math.round(detected.bpm / 2), `½ ${Math.round(detected.bpm / 2)}`)}
          {only(Math.round(detected.bpm * 2), `2× ${Math.round(detected.bpm * 2)}`)}
        </Row>
      )}
      {bpm && time !== "4/4" && (
        <Row label="Meter?">
          {time === "3/4" || time === "6/4" ? (
            <>
              {both(bpm, "3/4")}{both(Math.round(bpm / 3), "6/8")}
              <span className="text-xs text-muted-foreground">a waltz in quarters, or 6/8 in dotted quarters</span>
            </>
          ) : (
            <>
              {both(bpm, "6/8")}{both(bpm, "2/4")}{both(bpm, "4/4")}
              <span className="text-xs text-muted-foreground">beats split in 3 (6/8), in 2 (2/4), or a missed bar line (4/4)</span>
            </>
          )}
        </Row>
      )}
      {reference && (
        <Row label="songbpm">
          {reference.matches.length === 0 && <span className="text-muted-foreground">no match</span>}
          {reference.matches.map((match) => match.bpm !== null && (
            <Chip key={match.url} title={[match.title, match.duration].filter(Boolean).join(", ")} onClick={() => fill({ tempo: String(match.bpm) })}>
              {match.bpm}{match.key && `, ${match.key}`}
            </Chip>
          ))}
          {reference.relation && (
            <span className={cn("text-xs font-semibold", reference.relation === "same" ? "text-success" : reference.relation === "different" ? "text-destructive" : "text-warning")}>
              {reference.relation === "same" ? "agrees" : reference.relation}
            </span>
          )}
          {reference.matches[0] && (
            <a className="text-xs text-primary hover:underline" href={`https://songbpm.com${reference.matches[0].url}`} target="_blank" rel="noopener">open</a>
          )}
        </Row>
      )}
    </dl>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex flex-wrap items-center gap-2">{children}</dd>
    </>
  );
}
