import { MutationCache, QueryClient } from "@tanstack/react-query";
import { del, get } from "idb-keyval";
import { toast } from "sonner";
import { getIsOnline } from "../hooks/use-is-online";
import { songQueryKeys } from "../services/song-query-keys";
import { watchAccount } from "./account";
import { errorMessage } from "./error-message";
import { ACCOUNT_KEY, readRecords, type SavedRecord } from "./offline-records";
import { watchDownloadedRevisions } from "./offline-sheets";
import { keepDataOnDevice, onRecordsChanged, storageAvailable } from "./offline-store";

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: {
      /** The caller shows failures itself, so skip the shared error toast. */
      showsOwnError?: boolean;
    };
  }
}

/** Every failed action says so, unless its own code already does. */
export const createMutationCache = () =>
  new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      if (mutation.meta?.showsOwnError) return;
      console.error("Action failed:", error);
      toast.error(errorMessage(error));
    },
  });

export const queryClient = new QueryClient({
  mutationCache: createMutationCache(),
  defaultOptions: {
    queries: {
      gcTime: Infinity,
      staleTime: 1000 * 60 * 60, // 60 minutes
      // Requests fail offline instead of waiting. A failure keeps the data it
      // couldn't refresh, and reconnecting tries again.
      networkMode: "always",
      retry: (failures) => getIsOnline() && failures < 1,
      refetchOnReconnect: true,
      refetchOnWindowFocus: false,
    },
    // A change that can't be sent must say so, not wait silently in memory.
    mutations: { networkMode: "always" },
  },
});

watchAccount(queryClient);

/** Shows saved records. Data keeps its age, so an old copy is refreshed soon. */
function showRecords(records: SavedRecord[], { replaceNewer }: { replaceNewer: boolean }) {
  const isAccount = ({ queryKey }: SavedRecord) => queryKey[0] === ACCOUNT_KEY[0];
  // The account goes first, as changing it clears other data from memory.
  for (const { queryKey, data, savedAt } of [...records.filter(isAccount), ...records.filter((r) => !isAccount(r))]) {
    // A time in the future comes from a wrong clock, so the real age is unknown.
    const updatedAt = savedAt > Date.now() ? 0 : savedAt;
    const current = queryClient.getQueryState(queryKey);
    if (replaceNewer || current?.data === undefined || current.dataUpdatedAt < updatedAt)
      queryClient.setQueryData(queryKey, data, { updatedAt });
  }
}

// Versions before 2026-12 saved everything as one entry under this name. Its songs
// are shown until the first full download, in case the update starts offline.
const OLD_CACHE = "reactQuery";
type OldCache = { clientState?: { queries?: { queryKey: unknown[]; state: { data?: unknown } }[] } };

async function showOldSongs() {
  const old = await get<OldCache>(OLD_CACHE);
  const songs = old?.clientState?.queries?.find(({ queryKey }) => queryKey[0] === songQueryKeys.catalog[0])?.state.data;
  if (Array.isArray(songs) && !queryClient.getQueryData(songQueryKeys.catalog))
    queryClient.setQueryData(songQueryKeys.catalog, songs, { updatedAt: 0 });
}

async function restoreRecords() {
  try {
    // Reading can take longer than the first downloads.
    showRecords(await readRecords(), { replaceNewer: false });
    if (queryClient.getQueryData(songQueryKeys.catalog)) await del(OLD_CACHE);
    else await showOldSongs();
  } catch (error) {
    // Nothing is deleted: the next start may be able to read it.
    console.warn("Couldn't read the offline data", error);
  }
  watchDownloadedRevisions(queryClient);
}

if (storageAvailable()) {
  // The storage always has the newest data, whichever tab downloaded it.
  onRecordsChanged((names) => {
    const changed = new Set(names);
    readRecords((name) => changed.has(name))
      .then((records) => showRecords(records, { replaceNewer: true }))
      .catch((error) => console.warn("Couldn't read changes from another tab", error));
  });
  const installed = typeof window !== "undefined" &&
    (window.matchMedia?.("(display-mode: standalone)").matches || "standalone" in navigator && navigator.standalone);
  if (installed) void keepDataOnDevice();
}

/**
 * Resolves once the saved data is in memory. The root route awaits it before the
 * loaders run, so they never see an empty cache instead of the offline songs. The
 * 5s limit is a safety net: the UI must not stay blank because the storage stalled.
 */
export const cacheRestored: Promise<unknown> = storageAvailable()
  ? Promise.race([restoreRecords(), new Promise((resolve) => setTimeout(resolve, 5000))])
  : Promise.resolve();
