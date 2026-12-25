/**
 * Dev only: what the song review on /dev (tempo, meter, key, capo, video)
 * exchanges with the dev server (scripts/dev/dev-tools-api.ts), and the shape
 * of the local review file behind it (scripts/youtube-backfill).
 */

export type Candidate = {
  id: string;
  title: string;
  channelTitle: string;
  thumbnailURL?: string;
};

// Each editable field tracks its own value plus a "saved" flag = "the user
// committed this". Unsaved fields track the DB (overwritten on every fetch);
// only saved fields are ever pushed. `db*` is the DB snapshot from the last
// fetch, used as the baseline and as the default for unsaved fields.
export type BackfillItem = {
  songId: string;
  title: string;
  artist: string;
  /** Top YouTube auto-search result, if one was found. */
  candidate: Candidate | null;
  /** Whether auto-search already ran (so re-runs don't burn quota again). */
  searched: boolean;

  dbYoutubeId: string | null;
  dbKey: string | null;
  dbCapo: number | null;
  dbTempo: string | null;
  dbTimeSignature: string | null;

  youtubeId: string | null;
  youtubeSaved: boolean;
  key: string | null;
  keySaved: boolean;
  capo: number | null;
  capoSaved: boolean;
  tempo: string | null;
  tempoSaved: boolean;
  timeSignature: string | null;
  timeSignatureSaved: boolean;

  /** Detected values `yt:push` wrote to the DB unreviewed; cleared once reviewed. */
  autoTempo?: string | null;
  autoTimeSignature?: string | null;

  /**
   * The key and capo (see chartKeyId) someone looked at and found right, even
   * if the recording is in another key. Local only, never pushed; it stops
   * counting as soon as the key or capo changes.
   */
  keyCheckedFor?: string | null;
};

export type BackfillField = "youtube" | "key" | "capo" | "tempo" | "timeSignature";
export const BACKFILL_FIELDS: readonly BackfillField[] = ["youtube", "key", "capo", "tempo", "timeSignature"];

/** Identifies a chart's key and capo, for `keyCheckedFor`. */
export const chartKeyId = (item: Pick<BackfillItem, "key" | "capo">): string =>
  `${item.key ?? ""}|${item.capo ?? 0}`;

export type TempoOpinion = {
  tempo: number;
  timeSignature: string;
  /** strong / good: the rules matched the reviewer ~9 in 10 times; check / weak: listen. */
  level: "strong" | "good" | "check" | "weak";
  reason: string;
};

export type AudioInfo = {
  detected?: {
    bpm?: number;
    bpmConfidence?: number;
    timeSignature?: string | null;
    meterConfidence?: number;
    key?: string;
    keyCheck?: string;
    keyConfidence?: number;
    /** The capo that would make the chart sound like the recording, if a usual one does. */
    matchingCapo?: number | null;
  };
  error?: string;
  reference?: {
    matches: { bpm: number | null; key: string | null; title: string; duration: string | null; url: string }[];
    /** detected BPM vs the reference BPMs: same / double / half / 3:2 / 2:3 / different */
    relation: string | null;
  };
  /** Hand-written review note (review-notes.json). */
  note?: string;
  /** Rule-based hint about a likely tempo/meter mistake, when there's no note. */
  hint?: string;
  /** Detection corrected by rules learned from reviewed songs. */
  opinion?: TempoOpinion;
};

export type ReviewItem = BackfillItem & { audio: AudioInfo | null };

/** Saves a field, or (`saved: false`) goes back to the DB value. */
export type ReviewEdit =
  | { field: BackfillField; saved: true; value: string | null }
  | { field: BackfillField; saved: false }
  /** Marks the key and capo as fine the way they are, or takes that back. */
  | { field: "keyChecked"; saved: boolean };
