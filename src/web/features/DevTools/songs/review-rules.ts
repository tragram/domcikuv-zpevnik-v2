/** What counts as done, which list a song is in, and what a field shows. */
import { chartKeyId, type BackfillField, type ReviewItem } from "src/lib/contracts/song-review";
import { parseYoutubeId } from "src/lib/youtube";

export type ReviewView = "tempo" | "keys";
export type Drafts = Partial<Record<BackfillField, string>>;

const text = (value: string | number | null | undefined) => (value === null || value === undefined ? "" : String(value));

type Stored = {
  saved: boolean;
  value: string | number | null;
  db: string | number | null;
  /** The DB value if yt:push wrote it from the detection, unreviewed. */
  auto?: string | null;
};

const VALUES: Record<BackfillField, (i: ReviewItem) => Stored> = {
  youtube: (i: ReviewItem) => ({ saved: i.youtubeSaved, value: i.youtubeId, db: i.dbYoutubeId }),
  key: (i: ReviewItem) => ({ saved: i.keySaved, value: i.key, db: i.dbKey }),
  capo: (i: ReviewItem) => ({ saved: i.capoSaved, value: i.capo, db: i.dbCapo }),
  tempo: (i: ReviewItem) => ({ saved: i.tempoSaved, value: i.tempo, db: i.dbTempo, auto: i.autoTempo }),
  timeSignature: (i: ReviewItem) => ({
    saved: i.timeSignatureSaved, value: i.timeSignature, db: i.dbTimeSignature, auto: i.autoTimeSignature,
  }),
};

// --- Tempo and meter ----------------------------------------------------------

/** Saved here, or in the DB from anyone but yt:push's unreviewed detection. */
const confirmed = (item: ReviewItem, field: "tempo" | "timeSignature") => {
  const { saved, db, auto } = VALUES[field](item);
  return saved || (!!db && db !== auto);
};
export const isTempoDone = (item: ReviewItem) => confirmed(item, "tempo") || confirmed(item, "timeSignature");
export const isTempoUnverified = (item: ReviewItem) =>
  !isTempoDone(item) && !!item.autoTempo && item.autoTempo === item.dbTempo;

const hasDetection = (item: ReviewItem) => !!item.audio?.detected?.bpm;
// The rule-based opinion matched the reviewer ~9 in 10 times at these levels.
const isSure = (item: ReviewItem) => ["strong", "good"].includes(item.audio?.opinion?.level ?? "");
// Detected 1, 2, 3 or 6 beats per bar: the meter is in doubt (6/8 often shows as 2 or 6, waltzes as 3).
const notFour = (item: ReviewItem) => item.audio?.detected?.timeSignature !== "4/4";

// --- Key and capo -------------------------------------------------------------

export const isKeyChecked = (item: ReviewItem) => item.keyCheckedFor === chartKeyId(item);
const mismatched = (item: ReviewItem) => !!item.audio?.detected?.keyCheck?.startsWith("recording");
export const isKeyDone = (item: ReviewItem) =>
  isKeyChecked(item) || (!!item.key && !!item.audio?.detected?.keyCheck && !mismatched(item));

// --- Lists --------------------------------------------------------------------

export type Group = { id: string; test: (item: ReviewItem) => boolean };

/** Per view: every song is in exactly one of the `groups`; `other` lists overlap. */
export const REVIEW: Record<ReviewView, { groups: Group[]; other: Group[]; isDone: (item: ReviewItem) => boolean }> = {
  tempo: {
    isDone: isTempoDone,
    groups: [
      { id: "listen", test: (i) => !isTempoDone(i) && hasDetection(i) && !isSure(i) },
      { id: "3/4 or 6/8?", test: (i) => !isTempoDone(i) && hasDetection(i) && isSure(i) && notFour(i) },
      { id: "likely right", test: (i) => !isTempoDone(i) && hasDetection(i) && isSure(i) && !notFour(i) },
      { id: "no detection", test: (i) => !isTempoDone(i) && !hasDetection(i) },
      { id: "done", test: isTempoDone },
    ],
    other: [{ id: "all", test: () => true }],
  },
  keys: {
    isDone: isKeyDone,
    groups: [
      { id: "no key", test: (i) => !isKeyDone(i) && !i.key },
      { id: "doesn't match recording", test: (i) => !isKeyDone(i) && !!i.key && mismatched(i) },
      { id: "no detection", test: (i) => !isKeyDone(i) && !!i.key && !mismatched(i) },
      { id: "done", test: isKeyDone },
    ],
    other: [
      { id: "video todo", test: (i) => !i.youtubeSaved },
      { id: "all", test: () => true },
    ],
  },
};

/** The first list that still has something to do. */
export const firstTodo = (view: ReviewView, items: ReviewItem[]): string =>
  REVIEW[view].groups.find((g) => items.some(g.test))?.id ?? "all";

export function listSongs(items: ReviewItem[], view: ReviewView, group: string, search: string): ReviewItem[] {
  const { groups, other } = REVIEW[view];
  const test = [...groups, ...other].find((g) => g.id === group)?.test ?? (() => true);
  const query = search.trim().toLowerCase();
  return items.filter((i) => test(i) && (!query || `${i.artist} ${i.title}`.toLowerCase().includes(query)));
}

// --- Fields -------------------------------------------------------------------

export type FieldState = {
  /** What the input shows. */
  value: string;
  kind: "pending" | "saved" | "confirmed" | "unverified" | "suggested" | "db";
  /** What is stored, in words. */
  label: string;
};

/** Prefills an empty, unsaved field so that a correct reading is one Save. */
function suggestion(item: ReviewItem, field: BackfillField): string {
  const { opinion, detected } = item.audio ?? {};
  if (field === "youtube") return item.candidate?.id ?? "";
  if (field === "tempo") return text(opinion?.tempo ?? (detected?.bpm ? Math.round(detected.bpm) : null));
  if (field === "timeSignature") return text(opinion?.timeSignature ?? detected?.timeSignature);
  return "";
}

export function fieldState(item: ReviewItem, field: BackfillField, draft?: string): FieldState {
  const { saved, value, db, auto } = VALUES[field](item);
  const stored = text(saved ? value : db);
  if (draft !== undefined) {
    const typed = (field === "youtube" && parseYoutubeId(draft)) || draft.trim();
    if (typed !== stored) {
      return { value: draft, kind: "pending", label: saved ? `not saved (saved: ${stored || "empty"})` : "not saved" };
    }
  }
  const shown = draft ?? stored;
  // yt:fetch marks a video that is already in the DB as saved.
  if (field === "youtube" && saved && stored && stored === db) return { value: shown, kind: "confirmed", label: "✓ in DB" };
  if (saved) return { value: shown, kind: "saved", label: `✓ saved ${stored || "as empty"}` };
  if (!stored) {
    const suggested = draft === undefined ? suggestion(item, field) : "";
    return suggested
      ? { value: suggested, kind: "suggested", label: "suggestion, not saved" }
      : { value: shown, kind: "db", label: "empty" };
  }
  if (field !== "tempo" && field !== "timeSignature") return { value: shown, kind: "db", label: `in DB: ${stored}` };
  return stored === auto
    ? { value: shown, kind: "unverified", label: `in DB: ${stored}, detected, unverified` }
    : { value: shown, kind: "confirmed", label: `✓ in DB: ${stored}` };
}
