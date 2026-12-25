/**
 * Reviews tempo and meter, or key, capo and video, song by song. Every Save
 * goes to the local review file; yt:push takes it to production.
 */
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import type { BackfillField, ReviewEdit, ReviewItem } from "src/lib/contracts/song-review";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { devRequest, errorText } from "../api";
import { ReviewCommands } from "../commands/CommandsPage";
import type { Commands } from "../commands/useCommands";
import { firstTodo, isTempoUnverified, listSongs, REVIEW, type Drafts, type ReviewView } from "./review-rules";
import { SongCard } from "./SongCard";

const HELP: Record<ReviewView, string> = {
  tempo: "Work from left to right: listen, 3/4 or 6/8?, likely right. A song is done once you saved its tempo or time here, or when the database has one that didn't come from the detection.",
  keys: "The key is that of the chords as written; the capo is added on top. A chart may be in another key than the recording on purpose: mark it as fine and it won't come up again.",
};

export function SongReview({ view, commands }: { view: ReviewView; commands: Commands }) {
  const [items, setItems] = useState<ReviewItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loads, setLoads] = useState(0);
  const [groups, setGroups] = useState<Partial<Record<ReviewView, string>>>({});
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search);
  const [drafts, setDrafts] = useState<Record<string, Drafts>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { reviewChangedAt, refresh, state } = commands;
  const locked = !!state?.reviewLocked;

  useEffect(() => {
    let current = true;
    devRequest<{ items: ReviewItem[] }>("/song-review").then(
      (data) => {
        if (!current) return;
        setItems(data.items);
        setLoads((n) => n + 1);
        setLoadError(null);
        setGroups((g) => ({
          tempo: g.tempo ?? firstTodo("tempo", data.items),
          keys: g.keys ?? firstTodo("keys", data.items),
        }));
      },
      (error) => current && setLoadError(errorText(error)),
    );
    return () => {
      current = false;
    };
  }, [reviewChangedAt]);

  const onDraft = useCallback((songId: string, changes: Drafts) => {
    setDrafts((all) => ({ ...all, [songId]: { ...all[songId], ...changes } }));
  }, []);

  /** Saves one after the other; stops at the first that's refused. */
  const onSave = useCallback(async (songId: string, edits: ReviewEdit[]) => {
    try {
      for (const edit of edits) {
        const { item } = await devRequest<{ item: ReviewItem }>("/song-review", { songId, ...edit });
        setItems((all) => all && all.map((i) => (i.songId === songId ? item : i)));
        // The field shows what's stored again, unless it was edited meanwhile.
        setDrafts((all) => {
          const field = edit.field as BackfillField;
          const typed = all[songId]?.[field];
          if (typed === undefined || (edit.saved && "value" in edit && typed !== edit.value)) return all;
          const { [field]: _, ...rest } = all[songId];
          return { ...all, [songId]: rest };
        });
      }
      setErrors(({ [songId]: _, ...rest }) => rest);
      void refresh(); // a push preview made before this is out of date now
    } catch (error) {
      setErrors((all) => ({ ...all, [songId]: errorText(error) }));
    }
  }, [refresh]);

  const { groups: tabs, other, isDone } = REVIEW[view];
  const group = groups[view] ?? "all";
  const done = items?.filter(isDone).length ?? 0;
  const unverified = view === "tempo" ? items?.filter(isTempoUnverified).length ?? 0 : 0;
  const tab = (id: string, test: (item: ReviewItem) => boolean) => (
    <Button key={id} size="sm" isActive={id === group} onClick={() => setGroups((g) => ({ ...g, [view]: id }))}>
      {id} <span className="opacity-70">{items?.filter(test).length}</span>
    </Button>
  );

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-4 px-4 pb-16 sm:px-8">
      <ReviewCommands commands={commands} />
      {loadError && <p role="alert" className="text-destructive">{loadError}</p>}
      {items && (
        <>
          <header className="sticky top-0 z-40 -mx-4 flex flex-col gap-2 border-b bg-background/95 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8">
            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="text-2xl font-bold">{view === "tempo" ? "Tempo & time" : "Keys & video"}</h1>
              <span className="text-sm text-muted-foreground">
                {done} done, {items.length - done} to review
                {unverified > 0 && ` (${unverified} of them already in the DB as unverified detections)`}
              </span>
            </div>
            <progress className="h-1.5 w-full accent-(--success)" value={done} max={items.length || 1} aria-label="Songs done" />
            <div className="flex flex-wrap items-center gap-2">
              {tabs.map((g) => tab(g.id, g.test))}
              <span className="mx-1 h-6 w-px bg-border" />
              {other.map((g) => tab(g.id, g.test))}
              <Input
                className="ml-auto h-8 w-60"
                type="search"
                placeholder="Artist or title"
                aria-label="Search by artist or title"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {locked && (
              <p role="status" className="text-sm font-semibold text-warning">
                {state?.running} is updating the review file. You can save again when it finishes.
              </p>
            )}
          </header>
          <p className="text-sm text-muted-foreground">{HELP[view]}</p>
          <SongList
            // A new list only when asked for one: a song you just saved stays put.
            key={[view, group, query, loads].join("|")}
            items={items}
            initial={() => listSongs(items, view, group, query)}
            {...{ view, drafts, errors, locked, onDraft, onSave }}
          />
        </>
      )}
    </main>
  );
}

type SongListProps = {
  items: ReviewItem[];
  initial: () => ReviewItem[];
  view: ReviewView;
  drafts: Record<string, Drafts>;
  errors: Record<string, string>;
  locked: boolean;
  onDraft: (songId: string, changes: Drafts) => void;
  onSave: (songId: string, edits: ReviewEdit[]) => Promise<void>;
};

function SongList({ items, initial, view, drafts, errors, locked, onDraft, onSave }: SongListProps) {
  const [ids] = useState(() => initial().map((i) => i.songId));
  const byId = useMemo(() => new Map(items.map((i) => [i.songId, i])), [items]);
  if (!ids.length) return <p className="py-12 text-center text-muted-foreground">Nothing here.</p>;
  return (
    <ul className="flex flex-col gap-4">
      {ids.map((id) => {
        const item = byId.get(id);
        return item && (
          <SongCard
            key={id}
            item={item}
            view={view}
            drafts={drafts[id]}
            error={errors[id]}
            locked={locked}
            onDraft={onDraft}
            onSave={onSave}
          />
        );
      })}
    </ul>
  );
}
