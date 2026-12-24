import { useQuery } from "@tanstack/react-query";
import Fuse from "fuse.js";
import { useMemo } from "react";

import type { UserData } from "~/hooks/use-user-data";
import { useIsOnline } from "~/hooks/use-is-online";
import { pendingSongsQueryOptions } from "~/services/song-service";
import type { SongDataApi } from "src/lib/contracts/api-types";
import { to_ascii } from "src/lib/song-ids";
import { SongData } from "src/lib/songData";
import { useQueryStore } from "./searchStore";
import { songSearchKeys } from "./songSearch";
import { isWorthSearchingOnline } from "./useExternalSearch";

const MIN_QUERY_LENGTH = 3;

const toSongData = (rows: SongDataApi[]) => rows.map((row) => new SongData(row));

/**
 * Songs that exist only as a submission awaiting approval. They are a fallback
 * between the local list and external search: offered whenever external search
 * is, so a waiting import is found before it's imported again, and never part
 * of browsing.
 *
 * @param localSongs current local results; a pending song already among them
 *   (e.g. pinned in the viewer's songbook) isn't repeated.
 * @param bestLocalScore best local fuzzy match from useDisplayedSongs.
 */
export function usePendingSearch(
  userData: UserData,
  localSongs: SongData[],
  bestLocalScore: number,
) {
  const query = useQueryStore((state) => state.query).trim();
  const externalSearchTriggered = useQueryStore((state) => state.externalSearchTriggered);
  // Online-only: opening a result has to fetch its sheet.
  const isOnline = useIsOnline();
  const enabled =
    isOnline && !!userData && !userData.loginExpired && query.length >= MIN_QUERY_LENGTH &&
    isWorthSearchingOnline(query, bestLocalScore, externalSearchTriggered);

  const { data, isLoading } = useQuery({
    ...pendingSongsQueryOptions(userData?.profile.id),
    select: toSongData,
    enabled,
  });

  const fuse = useMemo(() => new Fuse(data ?? [], {
    includeScore: true,
    keys: songSearchKeys,
    ignoreLocation: true,
    // Stricter than the local list: a fallback shouldn't add more vague matches.
    threshold: 0.3,
  }), [data]);

  const matches = useMemo(() => {
    if (!enabled) return [];
    const localIds = new Set(localSongs.map((song) => song.id));
    return fuse.search(to_ascii(query).toLowerCase())
      .filter((match) => !localIds.has(match.item.id));
  }, [enabled, fuse, localSongs, query]);
  const pendingSongs = useMemo(() => matches.map((match) => match.item), [matches]);

  return {
    pendingSongs,
    bestPendingScore: matches[0]?.score ?? Infinity,
    isLoadingPending: isLoading,
  };
}
