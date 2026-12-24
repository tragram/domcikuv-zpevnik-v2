import { QueryClient, queryOptions, useQuery } from "@tanstack/react-query";
import memoizeOne from "memoize-one";
import { queryClient } from "src/web/lib/query-client";
import client from "src/worker/api-client";
import type { UserProfileDB } from "src/lib/contracts/users";
import { SongVersionDB } from "src/lib/db/schema";
import { fetchFavorites, fetchSubmissions } from "~/services/user-service";
import { ApiException, makeApiRequest } from "src/lib/contracts/jsend";
import { accountUserId, isLoginExpired } from "src/web/lib/account";
import { authClient } from "src/web/lib/auth-client";
import { quickRequest } from "src/web/lib/error-message";
import { ACCOUNT_KEY, download, saveAccount, updateSavedSongbook, type Account } from "src/web/lib/offline-records";
import { keepDataOnDevice } from "src/web/lib/offline-store";
import { showLoginExpired } from "src/web/lib/login-expired";
import { parseDBDates } from "../services/song-service";
import type { SongbookEntryApi, SongVersionApi } from "src/lib/contracts/api-types";
import { songQueryKeys } from "~/services/song-query-keys";

export type UserData = {
  profile: NonNullable<UserProfileDB>;
  submissions: SongVersionApi[];
  // Set of favorited song ids (membership). Derived from songbookEntries.
  favoriteIds: Set<string>;
  // Per-song personal pin / key / capo, keyed by songId.
  songbookEntries: Map<string, SongbookEntryApi>;
  // The songbook can be shown, but the server won't accept anything from them.
  loginExpired?: boolean;
} | null;

// Build the membership Set + per-song Map from the favorites payload.
export const indexSongbookEntries = (
  entries: readonly SongbookEntryApi[] | undefined,
) => {
  const list = entries ?? [];
  return {
    favoriteIds: new Set(list.map((e) => e.songId)),
    songbookEntries: new Map(list.map((e) => [e.songId, e])),
  };
};

export const sessionQueryOptions = () =>
  queryOptions({
    queryKey: ACCOUNT_KEY,
    staleTime: 15 * 60_000,
    refetchOnWindowFocus: true,
    // Fails when the server gives no answer: whoever was logged in stays so, here
    // and on the device.
    queryFn: async ({ client: cache }): Promise<SessionData> => {
      const requestedAt = Date.now();
      const { data, error } = await authClient.getSession({ fetchOptions: quickRequest().init });
      if (error && error.status !== 401) throw new ApiException(error.message ?? error.statusText, error.status);
      // A Wi-Fi login page can answer anything with its own "success".
      if (data && !data.user?.id) throw new Error("Unexpected answer about the login");

      // Without the session itself: its token has no business in the page's storage.
      const account = await saveAccount(data?.user ?? null, requestedAt);
      if (account && account.user.id !== accountUserId(cache)) void keepDataOnDevice();
      if (account?.expired && window.location.pathname !== "/login") showLoginExpired();
      return account;
    },
  });

/** A refusal means that the login has changed, so find out who is logged in. */
async function accountRequest<T>(cache: QueryClient, request: () => Promise<T>): Promise<T> {
  if (isLoginExpired(cache)) throw new ApiException("AUTH_REQUIRED", 401, "AUTH_REQUIRED");
  try {
    return await request();
  } catch (error) {
    if (error instanceof ApiException && (error.status === 401 || error.code === "ACCOUNT_CHANGED"))
      void cache.invalidateQueries({ queryKey: ACCOUNT_KEY });
    throw error;
  }
}

export const favoritesQueryOptions = (userId?: string) =>
  queryOptions({
    queryKey: songQueryKeys.userFavorites(userId),
    queryFn: ({ client: cache, queryKey }) =>
      download(queryKey, () => accountRequest(cache, () => fetchFavorites(userId)), userId),
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: true,
  });

// Another user's public songbook entries (their saved key/capo, and pinned
// drafts inline).
export const songbookEntriesQueryOptions = (ownerId: string) =>
  queryOptions({
    queryKey: songQueryKeys.userSongbook(ownerId),
    queryFn: ({ queryKey }): Promise<SongbookEntryApi[]> => download(queryKey, () => makeApiRequest(() =>
      client.api.favorites.of[":userId"].$get({ param: { userId: ownerId } }, quickRequest()),
    )),
  });

/**
 * Reads one song's songbook entry (and whether it's a favorite) from the *live*
 * favorites cache, so optimistic add/remove and auto-saved key/capo are picked
 * up immediately. Falls back to the song's frozen loader snapshot
 * (`fallbackIsFavorite`) only while the cache is still cold. Shared by the heart
 * toggle and the song-view transpose hook so "is it a favorite / what's saved"
 * is read in exactly one way.
 */
export function useSongbookEntry(
  songId: string,
  userId: string | undefined,
  fallbackIsFavorite: boolean,
) {
  const { data: favorites } = useQuery({
    ...favoritesQueryOptions(userId),
    enabled: !!userId,
  });
  const entry = favorites?.find((e) => e.songId === songId);
  return {
    entry,
    isFavorite: favorites ? !!entry : fallbackIsFavorite,
  };
}

/** A change of the songbook, as a function of its entries. */
type SongbookChange = (entries: SongbookEntryApi[]) => SongbookEntryApi[];

export const addEntry = (entry: SongbookEntryApi): SongbookChange => (entries) =>
  entries.some((e) => e.songId === entry.songId) ? entries : [...entries, entry];

export const removeEntry = (songId: string): SongbookChange => (entries) =>
  entries.filter((e) => e.songId !== songId);

export const patchEntry = (songId: string, patch: Partial<SongbookEntryApi>): SongbookChange => (entries) =>
  entries.map((e) => (e.songId === songId ? { ...e, ...patch } : e));

/**
 * The two steps of every songbook change. First show it in memory, while the
 * request is on its way; callers undo that if it fails. Once the server accepts
 * it, `confirmSongbookChange` saves it on the device as well.
 */
export function showSongbookChange(cache: QueryClient, userId: string | undefined, change: SongbookChange) {
  cache.setQueryData<SongbookEntryApi[]>(
    songQueryKeys.userFavorites(userId),
    (entries) => entries && change(entries),
  );
}

export async function confirmSongbookChange(cache: QueryClient, userId: string, change: SongbookChange) {
  await updateSavedSongbook(userId, change);
  // Again: a refresh may have replaced the songbook in the meantime.
  showSongbookChange(cache, userId, change);
}

export const submissionsQueryOptions = (userId?: string) =>
  queryOptions({
    queryKey: songQueryKeys.userSubmissions(userId),
    queryFn: ({ client: cache, queryKey }) =>
      download(queryKey, () => accountRequest(cache, () => fetchSubmissions(userId)), userId),
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: true,
  });

type SessionData = Account<NonNullable<
  Awaited<ReturnType<typeof authClient.getSession>>["data"]
>["user"]>;

const sessionToProfile = ({ user, expired }: NonNullable<SessionData>) =>
  ({ ...parseDBDates(user), ...(expired && { isAdmin: false, isTrusted: false }) }) as NonNullable<UserProfileDB>;

// Keep the same derived data when navigating between consumers of the query cache.
const deriveUserData = memoizeOne((
  sessionData: NonNullable<SessionData>,
  favorites: SongbookEntryApi[] | undefined,
  submissions: SongVersionApi[] | undefined,
): UserData => ({
  profile: sessionToProfile(sessionData),
  ...indexSongbookEntries(favorites),
  submissions: submissions ?? [],
  loginExpired: !!sessionData.expired,
}));

/**
 * The logged-in user, or null. With `evenIfExpired` also someone whose login has
 * expired: use it to show their songbook, and check `loginExpired` before offering
 * anything that needs the server.
 */
export function useUserData({ evenIfExpired = false } = {}) {
  const { data: sessionData, isPending: isAuthSyncing } = useQuery(
    sessionQueryOptions(),
  );

  const isLoggedIn = !!sessionData && !sessionData.expired;
  const userId = sessionData?.user.id;
  const { data: favorites, isFetching: isFavoritesSyncing } = useQuery({
    ...favoritesQueryOptions(userId),
    enabled: isLoggedIn,
  });

  const { data: submissions, isFetching: isSubmissionsSyncing } = useQuery({
    ...submissionsQueryOptions(userId),
    enabled: isLoggedIn,
  });

  const userData = sessionData && (isLoggedIn || evenIfExpired)
    ? deriveUserData(sessionData, favorites, submissions) : null;

  return {
    userData,
    isSyncing: isAuthSyncing || isFavoritesSyncing || isSubmissionsSyncing,
  };
}

export async function getUserData(): Promise<UserData> {
  // The last known login counts until the server says otherwise. Without one, and
  // without an answer, there is nobody to show.
  const data = await queryClient.ensureQueryData(sessionQueryOptions()).catch(() => null);

  if (!data || data.expired) {
    return null;
  }

  const userId = data.user.id;

  // Favorites/submissions may be unreachable offline; fall back to whatever is
  // already cached rather than failing the route load.
  const [favorites, submissions] = await Promise.all([
    queryClient
      .ensureQueryData(favoritesQueryOptions(userId))
      .catch(() =>
        queryClient.getQueryData<SongbookEntryApi[]>(songQueryKeys.userFavorites(userId)),
      ),
    queryClient
      .ensureQueryData(submissionsQueryOptions(userId))
      .catch(() =>
        queryClient.getQueryData<SongVersionDB[]>(songQueryKeys.userSubmissions(userId)),
      ),
  ]);

  return {
    profile: sessionToProfile(data),
    ...indexSongbookEntries(favorites),
    submissions: submissions ?? [],
  } as UserData;
}

/**
 * Like getUserData, but revalidates the session first instead of trusting the
 * persisted copy (which can be stale in both directions: still logged-out right
 * after an OAuth callback, still logged-in after the cookie expired). Never
 * throws — offline or failed fetches degrade to cached data / logged-out.
 */
export async function refreshUserData(): Promise<UserData> {
  // A check started before the login would answer "nobody".
  await queryClient.cancelQueries({ queryKey: ACCOUNT_KEY });
  await queryClient.fetchQuery({ ...sessionQueryOptions(), staleTime: 0 }).catch(() => undefined);
  return getUserData().catch(() => null);
}
