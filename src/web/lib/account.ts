import type { QueryClient } from "@tanstack/react-query";
import type { SongDataApi } from "src/lib/contracts/api-types";
import { ApiException } from "src/lib/contracts/jsend";
import { useFilterSettingsStore } from "../features/SongView/hooks/filterSettingsStore";
import { useViewSettingsStore } from "../features/SongView/hooks/viewSettingsStore";
import { songQueryKeys } from "../services/song-query-keys";
import { ACCOUNT_KEY, type Account } from "./offline-records";
import { isPrivateSheet } from "./offline-sheets";

const shownAccount = (cache: QueryClient) => cache.getQueryData<Account>(ACCOUNT_KEY);

/**
 * Id of the user whose data the app shows, read without subscribing to changes.
 * Their login may have expired, so this says nothing about what they may do.
 */
export const accountUserId = (cache: QueryClient) => shownAccount(cache)?.user.id;

export const isLoginExpired = (cache: QueryClient) => !!shownAccount(cache)?.expired;

/** A refusal means that the login has changed, so find out who is logged in. */
export async function accountRequest<T>(cache: QueryClient, request: () => Promise<T>): Promise<T> {
  if (isLoginExpired(cache)) throw new ApiException("AUTH_REQUIRED", 401, "AUTH_REQUIRED");
  try {
    return await request();
  } catch (error) {
    if (error instanceof ApiException && (error.status === 401 || error.code === "ACCOUNT_CHANGED"))
      void cache.invalidateQueries({ queryKey: ACCOUNT_KEY });
    throw error;
  }
}

// Everything not listed may belong to the account, so new queries are safe by default.
const publicData = new Set<unknown>([
  songQueryKeys.catalog[0], songQueryKeys.publicSongbooks[0], songQueryKeys.songbooks[0],
]);

/**
 * Drops from memory what only the previous person may see, and the settings that
 * would act on their behalf. The device storage has its own rules (offline-records.ts).
 */
function forgetAccountInMemory(cache: QueryClient) {
  cache.removeQueries({
    predicate: ({ queryKey, state }) => {
      const root = queryKey[0];
      if (root === ACCOUNT_KEY[0] || publicData.has(root)) return false;
      return root !== songQueryKeys.sheets[0] || isPrivateSheet(state.data as SongDataApi | undefined);
    },
  });
  useFilterSettingsStore.setState({ selectedSongbookId: null, onlyFavorites: false });
  useViewSettingsStore.getState().actions.setShareSession(false);
}

/** Cleans up whenever the shown user changes, whether here or in another tab. */
export function watchAccount(cache: QueryClient) {
  let shown = accountUserId(cache);
  return cache.getQueryCache().subscribe(({ query }) => {
    if (query.queryKey[0] !== ACCOUNT_KEY[0]) return;
    const previous = shown;
    shown = accountUserId(cache);
    if (previous && previous !== shown) forgetAccountInMemory(cache);
  });
}
