import { useQuery } from "@tanstack/react-query";
import Fuse from "fuse.js";
import memoizeOne from "memoize-one";
import { useMemo } from "react";

import { useFilterSettingsStore } from "~/features/SongView/hooks/filterSettingsStore";
import { to_ascii } from "src/lib/song-ids";
import { SongData } from "src/lib/songData";
import type { SongDB, SortSettings } from "~/types/types";
import { songbookEntriesQueryOptions, type UserData } from "~/hooks/use-user-data";
import { useQueryStore } from "./searchStore";
import { CLOSE_MATCH_SCORE, songSearchKeys } from "./songSearch";
import { useSortSettingsStore } from "./Toolbar/SortMenu";
import { applyFilters, sortSongs, type AppliedFilters } from "./Toolbar/filters/songFilters";
import { songsQueryOptions } from "~/hooks/use-songDB";
import { songbookSheet } from "src/lib/song-selection";

export interface DisplayedSongs {
  /** The list to render, always filtered: fuzzy search results while searching, else sorted. */
  songs: SongData[];
  /**
   * Best (lowest) fuzzy score among all local songs, even those hidden by the
   * filters, or Infinity when not searching. Consumed by useExternalSearch to
   * decide whether an online search is worth offering.
   */
  bestLocalScore: number;
  /** No listed song is a close match, and the filters hide a better one. */
  betterMatchHidden: boolean;
  /**
   * The other user whose songbook the list is scoped to (single-select of a
   * foreign songbook), else undefined. Drives both the base list here and the
   * `?songbook=` link param on each row, so the two can never drift apart.
   */
  foreignSongbookOwner?: string;
  /** That songbook couldn't be loaded, so only its official songs are listed. */
  songbookFailed: boolean;
}

const createFuse = (songs: SongData[]) => new Fuse(songs, {
  includeScore: true,
  keys: songSearchKeys,
  ignoreLocation: true,
  threshold: 0.4,
});

// Reuse the ordinary browse order across a trip into SongView.
const browseSongs = memoizeOne((
  songs: SongData[],
  songDB: SongDB,
  userData: UserData,
  filters: AppliedFilters,
  sort: SortSettings,
  scopedToSongbook: boolean,
) => sortSongs(
  applyFilters(songs, filters, {
    userData,
    availableSongbooks: songDB.songbooks,
    languageCounts: songDB.languages,
    scopedToSongbook,
  }),
  sort.field,
  sort.order,
));

export function useDisplayedSongs(
  songDB: SongDB,
  userData: UserData,
): DisplayedSongs {
  const sort = useSortSettingsStore();
  const query = useQueryStore((state) => state.query);
  const filters = useFilterSettingsStore();
  const { selectedSongbookId } = filters;

  // When the list is narrowed to a single *other* user's songbook, fetch that
  // songbook's contents on demand and use it as the base list — including the
  // owner's pending songs that aren't in the global SongDB. Kept fully isolated:
  // these songs never enter `songDB`, so they can't leak into anyone's browse.
  // A selected songbook that isn't in the list (no longer shared, or the list
  // isn't downloaded yet) is ignored, as in `filterSongbook`.
  const foreignOwner =
    selectedSongbookId && selectedSongbookId !== userData?.profile.id &&
    songDB.songbooks.some((book) => book.user === selectedSongbookId)
      ? selectedSongbookId
      : undefined;
  const { data: ownerEntries, isLoadingError: songbookFailed } = useQuery({
    ...songbookEntriesQueryOptions(foreignOwner ?? ""),
    enabled: !!foreignOwner,
  });
  // Observe the catalog already downloaded by useSongDB; never fetch here.
  // songDB.songs contains the viewer's pins, which aren't this owner's choices.
  const { data: officialSongs } = useQuery({ ...songsQueryOptions(), enabled: false });
  // Resolve each entry to a SongData: pinned drafts ship inline as `e.song`;
  // canonical entries are looked up in the raw catalog (the payload omits them
  // to stay small). Entries that resolve to neither (deleted) are dropped.
  const ownerSongs = useMemo(() => {
    if (!foreignOwner) return undefined;
    const toSong = (sheet: NonNullable<ReturnType<typeof songbookSheet>>) =>
      new SongData({ ...sheet, isFavoriteByCurrentUser: userData?.favoriteIds.has(sheet.id) });
    if (!ownerEntries) return (officialSongs ?? []).map(toSong);
    const byId = new Map(officialSongs?.map((s) => [s.id, s]));
    return ownerEntries
      .flatMap((entry) => {
        const sheet = songbookSheet(byId.get(entry.songId), entry);
        return sheet ? [toSong(sheet)] : [];
      });
  }, [foreignOwner, ownerEntries, officialSongs, userData?.favoriteIds]);
  // Until the owner's songbook loads, fall back to the global list (filtered by
  // songbook below shows its approved subset), then swap to the full set.
  const baseSongs = foreignOwner && ownerSongs ? ownerSongs : songDB.songs;

  // Search respects the filters, but unlike browsing (hence `scopedToSongbook`)
  // it includes published songs awaiting an official selection.
  const searchedSongs = useMemo(() => applyFilters(baseSongs, filters, {
    userData,
    availableSongbooks: songDB.songbooks,
    languageCounts: songDB.languages,
    scopedToSongbook: true,
  }), [baseSongs, filters, userData, songDB]);
  const fuse = useMemo(() => createFuse(searchedSongs), [searchedSongs]);
  // Without active filters, `applyFilters` returns the same array.
  const allFuse = useMemo(
    () => searchedSongs === songDB.songs ? undefined : createFuse(songDB.songs),
    [searchedSongs, songDB.songs],
  );

  const results = useMemo(() => {
    if (!query) return null;
    const text = to_ascii(query).toLowerCase();
    const matches = fuse.search(text);
    const bestListed = matches[0]?.score ?? Infinity;
    const bestLocalScore = Math.min(bestListed, allFuse?.search(text, { limit: 1 })[0]?.score ?? Infinity);
    return {
      songs: matches.map((match) => match.item),
      bestLocalScore,
      betterMatchHidden: bestListed > CLOSE_MATCH_SCORE && bestLocalScore < bestListed,
    };
  }, [fuse, allFuse, query]);

  return {
    songs: results?.songs ?? browseSongs(baseSongs, songDB, userData, filters, sort, !!foreignOwner && !!ownerEntries),
    bestLocalScore: results?.bestLocalScore ?? Infinity,
    betterMatchHidden: results?.betterMatchHidden ?? false,
    foreignSongbookOwner: foreignOwner,
    songbookFailed: !!foreignOwner && songbookFailed,
  };
}
