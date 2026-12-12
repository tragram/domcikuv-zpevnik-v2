import type { QueryClient } from "@tanstack/react-query";
import type { SongDataApi } from "src/lib/contracts/api-types";
import { songQueryKeys } from "../services/song-query-keys";

type CatalogMessage = { songs: SongDataApi[]; meta: unknown; updatedAt: number };

/**
 * Every tab persists its whole query cache to the same IndexedDB entry, so a
 * tab still holding an older catalog would overwrite the newer one another tab
 * just saved (and the 24h staleTime keeps it after a reload). Each newly
 * downloaded catalog is therefore handed to the other open tabs, together with
 * the incremental-sync bookmark that belongs to it.
 */
export function shareCatalogAcrossTabs(cache: QueryClient, channelName = "song-catalog") {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const channel = new BroadcastChannel(channelName);
  // Timestamps already exchanged; re-posting them would only copy ~MBs around.
  let received = 0;
  let sent = 0;

  channel.onmessage = ({ data }: MessageEvent<CatalogMessage>) => {
    const own = cache.getQueryState(songQueryKeys.catalog)?.dataUpdatedAt ?? 0;
    if (data.updatedAt <= own) return;
    received = data.updatedAt;
    cache.setQueryData(songQueryKeys.catalogMeta, data.meta);
    cache.setQueryData(songQueryKeys.catalog, data.songs, { updatedAt: data.updatedAt });
  };

  const unsubscribe = cache.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    const { queryKey, state } = event.query;
    if (queryKey.length !== 1 || queryKey[0] !== songQueryKeys.catalog[0]) return;
    if (!state.data || state.dataUpdatedAt === received || state.dataUpdatedAt === sent) return;
    sent = state.dataUpdatedAt;
    channel.postMessage({
      songs: state.data,
      meta: cache.getQueryData(songQueryKeys.catalogMeta),
      updatedAt: state.dataUpdatedAt,
    } satisfies CatalogMessage);
  });

  return () => {
    unsubscribe();
    channel.close();
  };
}
