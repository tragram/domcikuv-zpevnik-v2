import { defaultShouldDehydrateQuery, MutationCache, QueryClient } from "@tanstack/react-query";
import {
  PersistedClient,
  Persister,
  persistQueryClientRestore,
  persistQueryClientSubscribe,
} from "@tanstack/react-query-persist-client";
import { del, get, set } from "idb-keyval";
import { toast } from "sonner";
import { errorMessage } from "./error-message";
import { isSheetQuery, unavailableSheet, watchDownloadedRevisions } from "./offline-sheets";
import { songQueryKeys } from "../services/song-query-keys";
import { shareCatalogAcrossTabs } from "./catalog-tab-sync";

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
      networkMode: "offlineFirst",
      retry: 1, // Fail fast to fallback to cache
      refetchOnWindowFocus: false,
    },
  },
});

export function createIDBPersister(idbValidKey: IDBValidKey = "reactQuery") {
  return {
    persistClient: async (client: PersistedClient) => {
      const queries = client.clientState.queries.map(query => {
        const { state } = query;
        const isSheet = isSheetQuery(query.queryKey);
        if (state.status !== "error" || (!isSheet && query.queryKey[0] !== songQueryKeys.catalog[0])) return query;
        // Persist the download independently of the last network attempt.
        // Keep a confirmed denial across restarts, without its old sheet.
        const error = isSheet && unavailableSheet(state.error) ? { status: state.error.status } : null;
        return { ...query, state: { ...state, data: error ? undefined : state.data,
          status: error ? "error" : "success", error, fetchFailureReason: null, fetchStatus: "idle" } };
      });
      await set(idbValidKey, { ...client, clientState: { ...client.clientState, queries } });
    },
    restoreClient: async () => {
      return await get<PersistedClient>(idbValidKey);
    },
    removeClient: async () => {
      await del(idbValidKey);
    },
  } satisfies Persister;
}

export const queryPersister = createIDBPersister();

// it invalidates everyone's offline cache - hand bump on changes
// v2 requires structured songbook entries and explicit version metadata.
const CACHE_BUSTER = "v2";

const persistOptions = {
  queryClient,
  persister: queryPersister,
  // Never auto-evict: the offline song DB must survive months of being offline
  maxAge: Infinity,
  buster: CACHE_BUSTER,
};

let stopPersisting: (() => void) | undefined;
let persistenceCleared = false;

async function setupPersistence() {
  try {
    await persistQueryClientRestore(persistOptions);
  } catch (e) {
    // A corrupt/unreadable cache must not block startup — fall back to fetching.
    console.warn("Failed to restore persisted query cache", e);
  }
  // Subscribe to save only AFTER restoring, so an early save can't overwrite the
  // good persisted cache with a half-built one.
  if (persistenceCleared) return;
  watchDownloadedRevisions(queryClient);
  shareCatalogAcrossTabs(queryClient);
  stopPersisting = persistQueryClientSubscribe({
    ...persistOptions,
    dehydrateOptions: {
      shouldDehydrateQuery: (query) => {
        const [root, kind] = query.queryKey;
        if (root === "externalSearch" || root === songQueryKeys.pendingSongs[0] || (root === "song" && kind === "feed")) return false;
        if (root === songQueryKeys.catalog[0] && query.state.data !== undefined) return true;
        return defaultShouldDehydrateQuery(query) || (isSheetQuery(query.queryKey) &&
          query.state.status === "error" && (query.state.data !== undefined || unavailableSheet(query.state.error)));
      },
    },
  });
}

/**
 * Deletes the persisted offline snapshot and stops persisting for the rest of
 * this page's lifetime (so an in-flight query settling right before the reload
 * can't immediately re-save the state we just deleted). Used by the error
 * page to rebuild offline song data on the next load.
 */
export async function clearPersistedCache() {
  persistenceCleared = true;
  stopPersisting?.();
  await queryPersister.removeClient();
}

/**
 * Resolves once the persisted (offline) cache has been hydrated into the client.
 * The router's root route awaits this before running loaders, so a blocking loader
 * (e.g. the song route's `getSongDB`) never races an as-yet-unrestored cache — the
 * cause of a hard-reload-while-offline showing "no songs". The 5s race is a safety
 * net: the UI must never stay blank because IndexedDB stalled. The app shell itself
 * is NOT gated on this (it renders immediately); only route loaders wait.
 */
export const cacheRestored: Promise<unknown> =
  typeof indexedDB !== "undefined"
    ? Promise.race([
        setupPersistence(),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ])
    : Promise.resolve();
