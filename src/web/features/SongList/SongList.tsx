import { Trans, useLingui } from "@lingui/react/macro";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import {
  CheckCheck,
  Clock,
  Globe,
  LoaderCircle,
  RefreshCw,
  Search,
  X,
  Youtube,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import useLocalStorageState from "use-local-storage-state";
import { OfflineIndicator } from "~/components/OfflineIndicator";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import "~/features/SongList/SongList.css";
import { useIsOnline } from "~/hooks/use-is-online";
import { usePullToRefresh } from "~/hooks/use-pull-to-refresh";
import { refreshAll, refreshError } from "~/hooks/use-songDB";
import { useScrollDirection } from "~/hooks/use-scroll-direction";
import { UserData } from "~/hooks/use-user-data";
import { errorMessage } from "~/lib/error-message";
import { APP_NAME } from "~/lib/i18n";
import { cn } from "~/lib/utils";
import { SongData } from "src/lib/songData";
import { SongDB } from "~/types/types";
import { useFilterSettingsStore } from "../SongView/hooks/filterSettingsStore";
import { useQueryStore } from "./searchStore";
import SongRow from "./SongRow";
import Toolbar from "./Toolbar/Toolbar";
import { useDisplayedSongs } from "./useDisplayedSongs";
import { useExternalSearch } from "./useExternalSearch";
import { usePendingSearch } from "./usePendingSearch";
import { useYoutubeExport } from "./useYoutubeExport";
import { YOUTUBE_PLAYLIST_MAX } from "src/lib/youtube";

const SCROLL_OFFSET_KEY = "scrollOffset";

function SongList({
  songDB,
  songDBSyncing,
  loadError,
  userData,
}: {
  songDB: SongDB;
  songDBSyncing: boolean;
  loadError: Error | null;
  userData: UserData;
}) {
  const [scrollOffset, setScrollOffset] = useLocalStorageState<number>(
    SCROLL_OFFSET_KEY,
    { defaultValue: 0, storageSync: false },
  );

  const { songs, bestLocalScore, betterMatchHidden, foreignSongbookOwner, songbookFailed } = useDisplayedSongs(
    songDB,
    userData,
  );
  const { pendingSongs, bestPendingScore, isLoadingPending } = usePendingSearch(
    userData,
    songs,
    bestLocalScore,
  );
  const {
    externalSongs,
    isLoadingExternal,
    triggerExternalSearch,
    hasTriggeredExternalSearch,
    canSearchExternal,
    externalSearchError,
    retryExternalSearch,
  } = useExternalSearch(userData, Math.min(bestLocalScore, bestPendingScore));

  const { t } = useLingui();
  useEffect(() => {
    if (songbookFailed) {
      toast.error(t`Couldn’t load the whole songbook. Some songs may be missing.`, { id: "songbook-failed" });
    }
  }, [songbookFailed, t]);
  const { resetFilters } = useFilterSettingsStore();
  const { query, setQuery } = useQueryStore();
  const isToolbarVisible = useScrollDirection();
  const isOnline = useIsOnline();

  // Manual re-sync of the song DB (pull-to-refresh on touch, toolbar button on
  // desktop). Feedback while it runs comes from the existing sync bubble, which
  // reacts to the queries' isFetching.
  const queryClient = useQueryClient();
  const userId = userData?.profile.id;
  const lastRefresh = useRef(0);

  const refreshSongs = useCallback(async () => {
    // Cooldown: the spinner flashes but no queries fire.
    if (Date.now() - lastRefresh.current < 30_000) return;
    lastRefresh.current = Date.now();
    await refreshAll(queryClient, userId);
    const error = refreshError(queryClient);
    if (!error) return;
    lastRefresh.current = 0; // let the user try again at once
    toast.error(t`Couldn’t refresh the songs`, { description: errorMessage(error) });
  }, [queryClient, userId, t]);
  const refreshTarget = useRef<HTMLDivElement>(null);
  const { pullDistance, isReady } = usePullToRefresh(
    refreshTarget,
    refreshSongs,
    isOnline,
  );

  // --- Playlist mode ---
  // When active, rows show a checkbox and toggle selection instead of opening.
  const [playlistMode, setPlaylistMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const toggleSelect = useCallback((song: SongData) => {
    // Only songs with a video can be in the playlist; ignore the rest.
    if (!song.youtubeId) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(song.id)) next.delete(song.id);
      else next.add(song.id);
      return next;
    });
  }, []);

  const exitPlaylistMode = useCallback(() => {
    setPlaylistMode(false);
    setSelectedIds(new Set());
  }, []);

  const togglePlaylistMode = useCallback(() => {
    setPlaylistMode((on) => !on);
    setSelectedIds(new Set());
  }, []);

  // Only songs with a YouTube video can be selected / exported.
  const selectableSongs = useMemo(
    () => songs.filter((s) => s.youtubeId),
    [songs],
  );

  const allSelected =
    selectableSongs.length > 0 &&
    selectableSongs.every((s) => selectedIds.has(s.id));

  const toggleSelectAll = useCallback(() => {
    setSelectedIds(
      allSelected ? new Set() : new Set(selectableSongs.map((s) => s.id)),
    );
  }, [allSelected, selectableSongs]);

  const selectedVideoIds = useMemo(
    () =>
      selectableSongs
        .filter((s) => selectedIds.has(s.id))
        .map((s) => s.youtubeId!),
    [selectableSongs, selectedIds],
  );

  const { isExporting, exportPlaylist: runExport } = useYoutubeExport();
  const [playlistName, setPlaylistName] = useState("");
  const exportCount = Math.min(selectedVideoIds.length, YOUTUBE_PLAYLIST_MAX);
  const defaultPlaylistName = `${APP_NAME} – ${new Date().toISOString().slice(0, 10)}`;
  const exportPlaylist = useCallback(
    () =>
      runExport(selectedVideoIds, { title: playlistName.trim() || undefined }),
    [runExport, selectedVideoIds, playlistName],
  );

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestOffset = useRef(scrollOffset);
  const saveScrollOffset = useCallback(() => {
    if (debounceRef.current === null) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = null;
    setScrollOffset(latestOffset.current);
  }, [setScrollOffset]);
  // Navigation can unmount the list before the scroll debounce expires.
  useLayoutEffect(() => saveScrollOffset, [saveScrollOffset]);

  const virtualizer = useWindowVirtualizer({
    count: songs.length,
    estimateSize: () => 70,
    overscan: 10,
    initialOffset: () => latestOffset.current,
    onChange: (instance) => {
      const offset = instance.scrollOffset;
      if (offset === null || latestOffset.current === offset) return;
      latestOffset.current = offset;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(saveScrollOffset, 200);
    },
  });

  // --- Derived State ---
  const hasInternalResults = songs.length > 0;
  const hasExternalResults = externalSongs.length > 0;
  // Playlists are built from the regular list only.
  const hasPendingResults = !playlistMode && pendingSongs.length > 0;

  const showExternalSeparator =
    (hasInternalResults || hasPendingResults) &&
    canSearchExternal &&
    hasTriggeredExternalSearch &&
    hasExternalResults;

  // Wait for pending songs, so they don't push the button away under the cursor.
  const showSearchTrigger =
    canSearchExternal && !hasTriggeredExternalSearch && !isLoadingPending;

  const showUnifiedEmptyState =
    !hasInternalResults &&
    !hasPendingResults &&
    !betterMatchHidden &&
    (!canSearchExternal ||
      (hasTriggeredExternalSearch &&
        !isLoadingExternal &&
        !hasExternalResults));

  // Without this, a search that adds nothing to the local results looks ignored.
  const showNoExternalResults =
    hasTriggeredExternalSearch &&
    !isLoadingExternal &&
    !hasExternalResults &&
    !externalSearchError;

  // --- Render Helpers ---
  const renderInternalSongs = () => (
    <div
      className="List"
      style={{
        height: `${virtualizer.getTotalSize()}px`,
        width: "100%",
        position: "relative",
      }}
    >
      {virtualizer.getVirtualItems().map((item) => (
        <div
          key={songs[item.index].id}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: `${item.size}px`,
            transform: `translateY(${item.start - virtualizer.options.scrollMargin}px)`,
          }}
        >
          <SongRow
            song={songs[item.index]}
            maxRange={songDB.maxRange}
            userData={userData}
            songbookOwner={foreignSongbookOwner}
            playlistMode={playlistMode}
            isSelected={selectedIds.has(songs[item.index].id)}
            onToggleSelect={toggleSelect}
          />
        </div>
      ))}
    </div>
  );

  return (
    <div className="no-scrollbar w-full relative">
      <OfflineIndicator />
      <Toolbar
        isAdmin={!!userData && userData.profile.isAdmin}
        userData={userData}
        songDB={songDB}
        isVisible={isToolbarVisible}
        playlistMode={playlistMode}
        onTogglePlaylistMode={togglePlaylistMode}
        onRefresh={refreshSongs}
        isSyncing={songDBSyncing}
      />

      {/* Pull-to-refresh indicator: tracks the drag; once released, the sync
          bubble below takes over as the "refreshing" feedback. */}
      {pullDistance > 0 && (
        <div
          className="pointer-events-none fixed left-1/2 top-0 z-50"
          style={{ transform: `translate(-50%, ${pullDistance - 48}px)` }}
        >
          <div
            className={cn(
              "flex h-12 w-12 items-center justify-center rounded-full bg-background border shadow-lg",
              isReady ? "text-primary" : "text-muted-foreground",
            )}
          >
            <RefreshCw
              className="h-5 w-5"
              style={{ transform: `rotate(${pullDistance * 3}deg)` }}
            />
          </div>
        </div>
      )}

      {/* Floating Bottom-Right Sync Bubble */}
      {songDBSyncing && (
        <div className="fixed bottom-6 right-6 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-background border shadow-lg animate-in fade-in slide-in-from-bottom-4 primary">
          <RefreshCw className="h-5 w-5 animate-spin text-primary" />
        </div>
      )}

      {/* Playlist mode: selection / export action bar */}
      {playlistMode && (
        <div className="fixed inset-x-0 bottom-0 z-50 border-t bg-background shadow-lg backdrop-blur animate-in slide-in-from-bottom-4">
          <div className="container mx-auto flex max-w-3xl items-center gap-2 px-3 py-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={exitPlaylistMode}
              aria-label={t`Exit playlist mode`}
            >
              <X className="h-5 w-5" />
            </Button>
            {selectableSongs.length === 0 ? (
              <span className="whitespace-nowrap text-sm text-muted-foreground">
                <Trans>No songs with a video</Trans>
              </span>
            ) : (
              <Input
                value={playlistName}
                onChange={(e) => setPlaylistName(e.target.value)}
                placeholder={defaultPlaylistName}
                maxLength={150}
                aria-label={t`Playlist name`}
                className="h-9 flex-1"
              />
            )}
            <Button
              variant="outline"
              size="sm"
              className="ml-auto gap-2"
              disabled={selectableSongs.length === 0}
              onClick={toggleSelectAll}
            >
              <CheckCheck className="h-4 w-4" />
              {allSelected ? t`None` : t`All`}
            </Button>
            <Button
              size="sm"
              className="gap-2"
              disabled={selectedVideoIds.length === 0 || isExporting}
              onClick={exportPlaylist}
            >
              {isExporting ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Youtube className="h-4 w-4" />
              )}
              <Trans>Export ({exportCount})</Trans>
            </Button>
          </div>
        </div>
      )}

      <div
        ref={refreshTarget}
        className={cn("pt-[72px] sm:pt-20 pb-2", playlistMode && "pb-24")}
      >
        {/* The filters also apply to the search, so say when they are in the way. */}
        {betterMatchHidden && (
          <div className="container mx-auto flex max-w-3xl flex-col items-center gap-3 px-4 py-6 text-center">
            <p className="text-sm text-muted-foreground">
              {hasInternalResults
                ? <Trans>Your filters hide a better match.</Trans>
                : <Trans>Your filters hide the songs that match your search.</Trans>}
            </p>
            <Button variant="outline" className="gap-2" onClick={resetFilters}>
              <Search className="h-4 w-4" />
              <Trans>Reset filters and search all songs</Trans>
            </Button>
          </div>
        )}

        {/* SECTION 1: Internal Songs */}
        {hasInternalResults && renderInternalSongs()}

        {/* SECTION 2: Songs awaiting approval, when nothing local matches well */}
        {hasPendingResults && (
          <div className="container mx-auto max-w-3xl flex flex-col gap-2 pb-2">
            <div className="my-6 flex items-center gap-4">
              <div className="h-px bg-border flex-1" />
              <div className="flex items-center gap-2 px-4 text-xs font-medium text-primary uppercase tracking-wider whitespace-nowrap">
                <Clock className="w-3 h-3" />
                <Trans>Awaiting approval</Trans>
              </div>
              <div className="h-px bg-border flex-1" />
            </div>
            {pendingSongs.map((song) => (
              <SongRow
                key={song.id}
                song={song}
                maxRange={songDB.maxRange}
                userData={userData}
                linkToVersion
              />
            ))}
          </div>
        )}

        {/* SECTION 3: External Search Trigger & Results */}
        <div
          className={cn(
            "container mx-auto max-w-3xl flex flex-col gap-2 pb-2",
            !isOnline && "pb-11",
          )}
        >
          {showExternalSeparator && (
            <div className="my-6 flex items-center gap-4">
              <div className="h-px bg-border flex-1" />
              <div className="flex items-center gap-2 px-4 text-xs font-medium text-primary uppercase tracking-wider whitespace-nowrap">
                <Globe className="w-3 h-3" />
                <Trans>External sources</Trans>
              </div>
              <div className="h-px bg-border flex-1" />
            </div>
          )}

          {showSearchTrigger && (
            <div className="flex flex-col items-center justify-center py-6 gap-3">
              {!hasInternalResults && !hasPendingResults && !betterMatchHidden && (
                <p className="text-muted-foreground text-sm">
                  <Trans>No local songs found.</Trans>
                </p>
              )}
              <Button
                variant="outline"
                onClick={triggerExternalSearch}
                className="gap-2"
              >
                <Globe className="w-4 h-4" />
                <Trans>Search external sources</Trans>
              </Button>
            </div>
          )}

          {isLoadingExternal && (
            <div className="flex justify-center w-full py-8">
              <div className="flex flex-col items-center gap-2 animate-pulse text-muted-foreground">
                <Search className="w-6 h-6 animate-bounce" />
                <span className="text-sm"><Trans>Searching external sources…</Trans></span>
              </div>
            </div>
          )}

          {externalSearchError && (
            <div role="alert" className="flex flex-col items-center gap-3 py-6 text-center text-sm">
              <p><Trans>Searching external sources failed.</Trans> {errorMessage(externalSearchError)}</p>
              <Button variant="outline" onClick={() => void retryExternalSearch()}>
                <Trans>Try again</Trans>
              </Button>
            </div>
          )}

          {showNoExternalResults && !showUnifiedEmptyState && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              <Trans>No results found in external libraries.</Trans>
            </p>
          )}

          {hasTriggeredExternalSearch &&
            hasExternalResults &&
            externalSongs.map((song) => (
              <SongRow
                key={song.id}
                song={song}
                maxRange={undefined}
                userData={userData}
                externalSearch={true}
              />
            ))}
        </div>

        {/* SECTION 4: Unified Empty State */}
        {loadError && !hasInternalResults && !songDBSyncing ? (
          <div role="alert" className="flex flex-col items-center gap-4 p-6 text-center">
            <p className="text-xl font-bold text-primary"><Trans>Couldn’t load the songs</Trans></p>
            <p className="text-sm text-muted-foreground">{errorMessage(loadError)}</p>
            <Button onClick={() => void refreshAll(queryClient, userId)}><Trans>Try again</Trans></Button>
          </div>
        ) : showUnifiedEmptyState && (
          <div className="flex flex-col h-full w-full items-center justify-center">
            <div className="text-primary text-center text-xl font-bold sm:text-2xl border border-dashed p-8 rounded-lg m-6 w-[80%] max-w-[800px] items-center justify-center leading-[1.7] lg:p-16">
              <p>
                {query
                  ? <Trans>No songs match your search.</Trans>
                  : <Trans>No songs fulfill all the filters set!</Trans>}
              </p>
              {showNoExternalResults && (
                <p className="text-sm font-normal text-muted-foreground">
                  <Trans>No results found in external libraries either.</Trans>
                </p>
              )}
              <Button variant="outline" className="mt-6" onClick={query ? () => setQuery("") : resetFilters}>
                {query ? <Trans>Clear search</Trans> : <Trans>Reset all filters</Trans>}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default SongList;
