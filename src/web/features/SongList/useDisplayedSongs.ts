import Fuse from "fuse.js";
import memoizeOne from "memoize-one";
import { useMemo } from "react";

import { useFilterSettingsStore } from "~/features/SongView/hooks/filterSettingsStore";
import { to_ascii } from "src/lib/song-ids";
import type { SongData } from "src/lib/songData";
import type { SongDB, SortSettings } from "~/types/types";
import type { UserData } from "~/hooks/use-user-data";
import { useQueryStore } from "./searchStore";
import { CLOSE_MATCH_SCORE, songSearchKeys } from "./songSearch";
import { useSortSettingsStore } from "./Toolbar/SortMenu";
import { applyFilters, filterBrowseSongs, sortSongs, type AppliedFilters } from "./Toolbar/filters/songFilters";
import { useBaseSongs } from "./useBaseSongs";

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
  /** How many more songs would be listed without the filters; undefined when none are on. */
  hiddenCount?: number;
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
  const { songs: baseSongs, foreignOwner, scopedToSongbook, songbookFailed } = useBaseSongs(songDB, userData);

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
    const allMatches = allFuse?.search(text) ?? matches;
    const bestListed = matches[0]?.score ?? Infinity;
    const bestLocalScore = Math.min(bestListed, allMatches[0]?.score ?? Infinity);
    return {
      songs: matches.map((match) => match.item),
      unfilteredCount: allMatches.length,
      bestLocalScore,
      betterMatchHidden: bestListed > CLOSE_MATCH_SCORE && bestLocalScore < bestListed,
    };
  }, [fuse, allFuse, query]);

  const songs = results?.songs ?? browseSongs(baseSongs, songDB, userData, filters, sort, scopedToSongbook);
  const filtersActive = searchedSongs !== songDB.songs;
  const unfilteredCount = results?.unfilteredCount ?? filterBrowseSongs(songDB.songs, userData).length;

  return {
    songs,
    bestLocalScore: results?.bestLocalScore ?? Infinity,
    betterMatchHidden: results?.betterMatchHidden ?? false,
    // Someone else's songbook can also contain songs that aren't in `songDB`.
    hiddenCount: filtersActive ? Math.max(0, unfilteredCount - songs.length) : undefined,
    foreignSongbookOwner: foreignOwner,
    songbookFailed,
  };
}
