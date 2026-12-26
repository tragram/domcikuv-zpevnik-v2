import { Play } from "lucide-react";
import { memo, useState } from "react";
import type { BackfillField, ReviewEdit, ReviewItem } from "src/lib/contracts/song-review";
import { parseYoutubeId, youtubeEmbedUrl, youtubeThumbnailUrl, youtubeWatchUrl } from "src/lib/youtube";
import { cn } from "~/lib/utils";
import { KeyFields } from "./KeyFields";
import { fieldState, isTempoUnverified, REVIEW, type Drafts, type FieldState, type ReviewView } from "./review-rules";
import { TempoFields } from "./TempoFields";

type SongCardProps = {
  item: ReviewItem;
  view: ReviewView;
  drafts?: Drafts;
  error?: string;
  locked: boolean;
  onDraft: (songId: string, changes: Drafts) => void;
  onSave: (songId: string, edits: ReviewEdit[]) => Promise<void>;
};

export type FieldsProps = {
  item: ReviewItem;
  locked: boolean;
  field: (name: BackfillField) => FieldState;
  /** Fills fields without saving them. */
  fill: (changes: Drafts) => void;
  /** Saves fields the way they are shown. */
  save: (...names: BackfillField[]) => void;
  revert: (name: BackfillField) => void;
  edit: (edit: ReviewEdit) => void;
};

export const SongCard = memo(function SongCard({ item, view, drafts, error, locked, onDraft, onSave }: SongCardProps) {
  const { songId, audio } = item;
  const field = (name: BackfillField) => fieldState(item, name, drafts?.[name]);
  const props: FieldsProps = {
    item,
    locked,
    field,
    fill: (changes) => onDraft(songId, changes),
    save: (...names) =>
      void onSave(songId, names.map((name) => ({ field: name, saved: true, value: field(name).value }))),
    revert: (name) => void onSave(songId, [{ field: name, saved: false }]),
    edit: (edit) => void onSave(songId, [edit]),
  };
  const done = REVIEW[view].isDone(item);
  const unverified = view === "tempo" && isTempoUnverified(item);
  const videoId = parseYoutubeId(field("youtube").value);
  const note = audio?.note ?? audio?.hint;

  return (
    <li
      className={cn(
        "grid gap-4 rounded-lg border border-l-4 bg-card p-4 md:grid-cols-[20rem_minmax(0,1fr)]",
        // Most of a long list is off screen: skip its layout until it's needed.
        "[contain-intrinsic-size:auto_24rem] [content-visibility:auto]",
        done ? "border-l-success" : unverified && "border-l-warning",
      )}
      aria-label={`${item.artist}: ${item.title}`}
    >
      <Video key={videoId} id={videoId} search={`${item.artist} ${item.title}`} />
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-lg font-semibold">{item.title}</h2>
          <span className="text-muted-foreground">{item.artist}</span>
          <span className={cn("ml-auto text-sm", done ? "text-success" : unverified ? "text-warning" : "text-muted-foreground")}>
            {done ? "done" : unverified ? "in DB, unverified" : "to review"}
          </span>
        </div>
        {view === "tempo" && note && (
          <p className="rounded-md border-l-2 border-primary bg-muted px-3 py-2 text-sm whitespace-pre-wrap">
            <span className="font-semibold">{audio?.note ? "Review note" : "Automatic hint"}: </span>
            {note}
          </p>
        )}
        {view === "tempo" ? <TempoFields {...props} /> : <KeyFields {...props} />}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    </li>
  );
});

function Video({ id, search }: { id: string | null; search: string }) {
  const [playing, setPlaying] = useState(false);
  const frame = "aspect-video w-full rounded-md bg-muted object-cover";
  return (
    <div className="flex flex-col gap-2 text-sm">
      {!id ? (
        <div className={cn(frame, "flex items-center justify-center text-muted-foreground")}>no video</div>
      ) : playing ? (
        <iframe className={frame} src={youtubeEmbedUrl(id)} title={search} allow="autoplay; encrypted-media" allowFullScreen />
      ) : (
        <button type="button" className="relative cursor-pointer" aria-label={`Play ${search}`} onClick={() => setPlaying(true)}>
          <img className={frame} loading="lazy" src={youtubeThumbnailUrl(id)} alt="" />
          <span className="absolute inset-0 m-auto flex size-12 items-center justify-center rounded-full bg-overlay text-overlay-foreground"><Play className="size-5 fill-current" /></span>
        </button>
      )}
      <div className="flex gap-4 text-primary">
        {id && <a className="hover:underline" href={youtubeWatchUrl(id)} target="_blank" rel="noopener">Open on YouTube</a>}
        <a className="hover:underline" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(search)}`} target="_blank" rel="noopener">
          Search YouTube
        </a>
      </div>
    </div>
  );
}
