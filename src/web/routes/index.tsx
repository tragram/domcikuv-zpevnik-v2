import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { t } from "@lingui/core/macro";
import { z } from "zod/mini";
import { useQueryStore } from "~/features/SongList/searchStore";
import SongList from "~/features/SongList/SongList";
import { useFilterSettingsStore } from "~/features/SongView/hooks/filterSettingsStore";
import { publicSongbooksQueryOptions, useSongDB } from "~/hooks/use-songDB";
import {
  songbookEntriesQueryOptions,
  useUserData,
} from "~/hooks/use-user-data";
import { useIsOnline } from "~/hooks/use-is-online";
import { accountUserId } from "~/lib/account";

const indexSearchSchema = z.object({
  // Preselect a songbook by its owner's nickname slug, e.g. /?songbook=dominik.
  songbook: z.optional(z.string()),
  // Search for this text, e.g. an artist clicked in a song. Applied in searchStore.ts.
  search: z.optional(z.string()),
});

export const Route = createFileRoute("/")({
  validateSearch: indexSearchSchema,
  // Arriving via a shared songbook link (/?songbook=<nickname>): resolve the slug
  // to its owner and warm + persist that songbook's entries right away, so it's
  // available offline on the next launch (canonical songs are already prefetched
  // in __root). Fire-and-forget — never block the song list on it.
  beforeLoad: async ({ context, search }) => {
    if (!search.songbook) return;
    const songbooks = await context.queryClient
      .ensureQueryData(publicSongbooksQueryOptions())
      .catch(() => undefined);
    const ownerId = songbooks?.find((s) => s.nickname === search.songbook)?.user;
    const self = accountUserId(context.queryClient);
    if (ownerId && ownerId !== self) {
      context.queryClient.prefetchQuery(songbookEntriesQueryOptions(ownerId));
    }
  },
  component: Index,
});

function Index() {
  const { userData, isSyncing: isUserSyncing } = useUserData({ evenIfExpired: true });
  const { songDB, isSyncing, loadError, songbooksFetched, songbooksFailed, songbooksCurrent } = useSongDB(userData);
  const isOnline = useIsOnline();
  const { songbook: songbookSlug, search: linkedSearch } = Route.useSearch();
  const navigate = Route.useNavigate();
  const linkedQuery = useQueryStore((s) => s.linkedQuery);
  // Once the user searches for something else, the address no longer describes the list.
  useEffect(() => {
    if (!linkedSearch || linkedQuery) return;
    void navigate({ search: ({ search: _search, ...rest }) => rest, replace: true, resetScroll: false });
  }, [linkedSearch, linkedQuery, navigate]);
  const setSelectedSongbook = useFilterSettingsStore(
    (s) => s.setSelectedSongbook,
  );
  const selectedSongbook = useFilterSettingsStore((s) => s.selectedSongbookId);
  const selectionGone = songbooksCurrent && !isUserSyncing && !!selectedSongbook &&
    selectedSongbook !== userData?.profile.id &&
    !songDB.songbooks.some((book) => book.user === selectedSongbook);
  useEffect(() => {
    if (!selectionGone) return;
    setSelectedSongbook(null);
    toast.info(t`The songbook you selected isn’t shared anymore. Showing all songs.`, { id: "songbook-gone" });
  }, [selectionGone, setSelectedSongbook]);
  // Track which slug we've already resolved, so the effect acts once per slug
  // (and the "not found" toast fires only once, not on every re-render).
  const appliedSlug = useRef<string | null>(null);

  // Apply the URL slug once the songbook list has settled: resolve nickname ->
  // owner id and preselect that songbook. Load-only: later toolbar changes don't
  // rewrite the URL. Gate on `songbooksFetched` (the songbooks query, not the
  // unrelated songs `isSyncing`) so a mid-load empty list never triggers a false
  // "not found", and offline distinguish "can't reach it" from "doesn't exist".
  useEffect(() => {
    if (
      !songbookSlug ||
      !songbooksFetched ||
      appliedSlug.current === songbookSlug
    ) {
      return;
    }
    const match = songDB.songbooks.find((s) => s.nickname === songbookSlug);
    if (!match && isOnline && songbooksFailed) {
      // Not remembered as applied, so a later successful load still selects it.
      toast.error(t`Couldn’t load the list of songbooks. Please try again.`, { id: "songbooks-failed" });
      return;
    }
    appliedSlug.current = songbookSlug;
    if (match) {
      setSelectedSongbook(match.user);
    } else if (isOnline) {
      toast.error(t`Songbook “${songbookSlug}” not found.`);
    } else {
      toast.error(t`Songbook “${songbookSlug}” isn’t available offline.`);
    }
  }, [
    songbookSlug,
    songbooksFetched,
    songbooksFailed,
    songDB.songbooks,
    setSelectedSongbook,
    isOnline,
  ]);

  return (
    <SongList songDB={songDB} songDBSyncing={isSyncing} loadError={loadError} userData={userData} />
  );
}
