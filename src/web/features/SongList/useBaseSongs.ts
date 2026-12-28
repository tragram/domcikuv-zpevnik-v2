import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { songbookSheet } from "src/lib/song-selection";
import { SongData } from "src/lib/songData";
import { useFilterSettingsStore } from "~/features/SongView/hooks/filterSettingsStore";
import { songsQueryOptions } from "~/hooks/use-songDB";
import { songbookEntriesQueryOptions, type UserData } from "~/hooks/use-user-data";
import type { SongDB } from "~/types/types";

/**
 * The songs to filter: everyone's, or those of the one other user whose songbook
 * is selected. Shared by the song list and the dice, so both offer the same songs.
 */
export function useBaseSongs(songDB: SongDB, userData: UserData) {
  const selectedSongbookId = useFilterSettingsStore().selectedSongbookId;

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
  // Until the owner's songbook loads, fall back to the global list (its songbook
  // filter shows the approved subset), then swap to the full set.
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

  return {
    songs: ownerSongs ?? songDB.songs,
    /** Goes into each song's `?songbook=` link, so it opens as in that songbook. */
    foreignOwner,
    /** All of the owner's songs belong to the list, even those without an official version. */
    scopedToSongbook: !!foreignOwner && !!ownerEntries,
    songbookFailed: !!foreignOwner && songbookFailed,
  };
}
