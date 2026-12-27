import { SongDataDB } from "src/lib/db/schema";
import { queryClient } from "src/web/lib/query-client";
import type { ModifySongVersionSchema, SongModificationSchema } from "src/lib/contracts/admin-songs";
import type {
  SongDataAdminApi,
  SongDataApi,
  SongVersionAdminApi,
  SongVersionApi,
  SongVersionSummaryApi,
} from "src/lib/contracts/api-types";
import type { SessionSyncState } from "src/lib/contracts/session-sync";
import type { ExternalSearchResult } from "src/lib/contracts/external-search-schema";
import client, { AdminApi } from "src/worker/api-client";
import { SongData } from "src/lib/songData";
import {
  isValidSongLanguage,
  LanguageCount,
  Songbook,
  SongDB,
  SongLanguage,
} from "~/types/types";
import { UserData } from "../hooks/use-user-data";
import { handleApiResponse, makeApiRequest } from "src/lib/contracts/jsend";
import { QueryClient, queryOptions } from "@tanstack/react-query";
import { getIsOnline } from "~/hooks/use-is-online";
import { songbookSheet } from "src/lib/song-selection";
import { songQueryKeys } from "./song-query-keys";
import { accountUserId } from "src/web/lib/account";
import { quickRequest } from "src/web/lib/error-message";
import {
  download,
  readCatalog,
  removeDownload,
  replaceEverything,
  saveDownload,
} from "src/web/lib/offline-records";
import { isPrivateSheet, unavailableSheet } from "src/web/lib/offline-sheets";

interface Timestamped {
  createdAt?: Date | string;
  updatedAt?: Date | string;
  approvedAt?: Date | string | null;
  lastLogin?: Date | string | null;
}
export const parseDBDates = <T extends Timestamped>(o: T) => {
  return {
    ...o,
    createdAt: o.createdAt ? new Date(o.createdAt) : undefined,
    updatedAt: o.updatedAt ? new Date(o.updatedAt) : undefined,
    approvedAt: o.approvedAt
      ? new Date(o.approvedAt)
      : o.approvedAt === null
        ? null
        : undefined,
    lastLogin: o.lastLogin
      ? new Date(o.lastLogin)
      : o.lastLogin === null
        ? null
        : undefined,
  };
};

// --- Public API ---

/** Repairs a device that missed a change for whatever reason. */
const FULL_DOWNLOAD_EVERY = 30 * 24 * 60 * 60_000;

const downloadAllSongs = () => makeApiRequest(client.api.songs.$get);
const syncedTo = (answer: Awaited<ReturnType<typeof downloadAllSongs>>, fullAt: number) =>
  ({ version: answer.songDBVersion, lastUpdate: answer.lastUpdateAt, fullAt });

/**
 * Downloads what changed since the saved songs, or everything if there are none.
 * After a reset of the song DB version, the server answers with everything too.
 */
export const fetchSongs = async (cache = queryClient): Promise<SongDataApi[]> => {
  const saved = await readCatalog();
  const requestedAt = Date.now();
  const fullAge = saved ? requestedAt - saved.sync.fullAt : Infinity;
  // A negative age means that the device's clock was wrong at the time.
  const base = fullAge >= 0 && fullAge < FULL_DOWNLOAD_EVERY ? saved : undefined;
  const data = base
    ? await makeApiRequest(() => client.api.songs.incremental.$get({
        query: { songDBVersion: base.sync.version, lastUpdateAt: base.sync.lastUpdate },
      }))
    : await downloadAllSongs();

  const incremental = base && data.isIncremental ? base : undefined;
  let songs: SongDataApi[] = data.songs;
  if (incremental) {
    const songMap = new Map(incremental.songs.map((song) => [song.id, song]));
    for (const song of data.songs) {
      if (song.updateStatus === "deleted") songMap.delete(song.id);
      else songMap.set(song.id, song);
    }
    songs = Array.from(songMap.values());
  }
  songs = await saveDownload(songQueryKeys.catalog, songs,
    { requestedAt, sync: syncedTo(data, incremental?.sync.fullAt ?? requestedAt) });

  // Songbook entries saved with the official version come without its text, as it's
  // in the catalog. When another version becomes official, get the text from the server.
  const previous = new Map(saved?.songs.map((song) => [song.id, song.versionId]));
  if (songs.some(({ id, versionId }) => previous.has(id) && previous.get(id) !== versionId)) {
    for (const queryKey of [songQueryKeys.favorites, songQueryKeys.songbooks])
      void cache.invalidateQueries({ queryKey });
  }
  return songs;
};

/**
 * Replaces all offline data with freshly downloaded songs. Nothing is deleted
 * unless the download succeeds, so a failed repair can't leave the app empty.
 */
export async function repairOfflineData() {
  const requestedAt = Date.now();
  const data = await downloadAllSongs();
  await replaceEverything(data.songs, { requestedAt, sync: syncedTo(data, requestedAt) });
}

export const singleSongQueryOptions = (songId: string, versionId?: string) =>
  queryOptions({
    queryKey: songQueryKeys.sheet(songId, versionId),
    queryFn: async ({ client: cache, queryKey }) => {
      const requestedAt = Date.now();
      try {
        const sheet = (versionId
          ? await makeApiRequest(() => client.api.songs.fetch[":songId"][":versionId"].$get(
              { param: { songId, versionId } }, quickRequest()))
          : await makeApiRequest(() => client.api.songs.fetch[":id"].$get(
              { param: { id: songId } }, quickRequest()))) as SongDataApi;
        const owner = isPrivateSheet(sheet) ? accountUserId(cache) : undefined;
        // A link can open before the app knows who is logged in. Without an owner,
        // the sheet would stay on the device after logging out.
        if (isPrivateSheet(sheet) && !owner) return sheet;
        return await saveDownload(queryKey, sheet, { requestedAt, owner });
      } catch (error) {
        if (unavailableSheet(error)) await removeDownload(queryKey);
        throw error;
      }
    },
  });

export const songVersionsQueryOptions = (songId: string, viewerId?: string, shownVersionId?: string) =>
  queryOptions({
    queryKey: songQueryKeys.versionList(songId, viewerId, shownVersionId),
    queryFn: ({ queryKey }): Promise<SongVersionSummaryApi[]> => download(queryKey, () => makeApiRequest(() =>
      client.api.songs.versions[":songId"].$get({ param: { songId }, query: { shownVersionId } }),
    ), viewerId),
    staleTime: 60_000,
  });

/** Same lookup for offline navigation and the version table's availability. */
export function getCachedSongVersion(
  cache: QueryClient,
  songId: string,
  versionId: string,
  songs: readonly (SongData | SongDataApi)[] = [],
): SongData | SongDataApi | undefined {
  const exactState = cache.getQueryState(singleSongQueryOptions(songId, versionId).queryKey);
  // A confirmed removal/denial must not be resurrected by cache-first viewing.
  if (unavailableSheet(exactState?.error)) return undefined;
  const catalog = cache.getQueryData<SongDataApi[]>(songQueryKeys.catalog);
  const candidates = [exactState?.data as SongDataApi | undefined, ...songs,
    catalog?.find(song => song.id === songId && song.versionId === versionId)];
  let newest: SongData | SongDataApi | undefined;
  for (const sheet of candidates) {
    if (sheet?.id === songId && sheet.versionId === versionId &&
      (!newest || (sheet.versionRevision ?? 0) > (newest.versionRevision ?? 0))) newest = sheet;
  }
  return newest;
}

export const findOrFetchSong = async (
  songs: SongData[] | SongDataApi[],
  songId: string,
  versionId: string | undefined,
  queryClient: QueryClient,
): Promise<SongData> => {
  // Offline sheets open immediately. Online navigation resolves the current
  // sheet before returning a loader snapshot, including its concurrency token.
  if (!getIsOnline()) {
    const cached = versionId
      ? getCachedSongVersion(queryClient, songId, versionId, songs)
      : songs.find((song) => song.id === songId);
    if (cached) return cached instanceof SongData ? cached : new SongData(cached);
  }
  const options = singleSongQueryOptions(songId, versionId);
  const previousError = queryClient.getQueryState(options.queryKey)?.error;
  const raw = await queryClient.fetchQuery({
    ...options,
    staleTime: 0,
    retry: false,
  }).catch((error: unknown) => {
    // Losing the connection doesn't undo a confirmed removal or denial.
    if (unavailableSheet(previousError) && !unavailableSheet(error))
      queryClient.getQueryCache().find({ queryKey: options.queryKey })?.setState({ error: previousError });
    throw error;
  });
  if (raw.publishedVersionIds) {
    // A fresh sheet also carries fresh song-wide choices. Keep the badge's
    // catalog observation current without postponing the next catalog sync.
    const catalogUpdatedAt = queryClient.getQueryState(songQueryKeys.catalog)?.dataUpdatedAt;
    queryClient.setQueryData<SongDataApi[]>(songQueryKeys.catalog, (catalog) =>
      catalog?.map((song) => song.id === songId ? { ...song, publishedVersionIds: raw.publishedVersionIds } : song),
    { updatedAt: catalogUpdatedAt });
  }
  return new SongData(raw);
};

export const fetchPublicSongbooks = (): Promise<Songbook[]> =>
  download(songQueryKeys.publicSongbooks, async () => {
    const response = await makeApiRequest(client.api.songs.songbooks.$get);
    return response.map((s) => ({ ...s, songIds: new Set(s.songIds) }) as Songbook);
  });

export const fetchFeed = async (
  masterNickname: string,
): Promise<SessionSyncState> => {
  const response = await client.api.session[":masterNickname"].$get({
    param: { masterNickname },
    query: {},
  });
  // The live state itself isn't wrapped in JSend, but errors are.
  if (!response.ok) return handleApiResponse<{ data: never }>(response);
  return (await response.json()) as SessionSyncState;
};

export const pendingSongsQueryOptions = (userId?: string) =>
  queryOptions({
    queryKey: [...songQueryKeys.pendingSongs, userId],
    queryFn: async () =>
      (await makeApiRequest(() => client.api.songs.pending.$get())) as SongDataApi[],
    staleTime: 60 * 60_000,
  });

// Returns the raw API rows so callers can cache plain data; building SongData
// instances is left to a `select` (a persisted class instance would rehydrate
// as a method-less plain object).
export const fetchExternalSearch = async (
  query: string,
): Promise<ExternalSearchResult[]> => {
  return await makeApiRequest(() =>
    client.api.songs.external.search.$get({ query: { q: query } }),
  );
};

// --- Admin API ---
export const getSongsAdmin = async (
  adminApi: AdminApi,
): Promise<SongDataDB[]> => {
  const response = await makeApiRequest(adminApi.songs.$get);
  return response.map(parseDBDates);
};

export const getVersionsAdmin = async (
  adminApi: AdminApi,
): Promise<SongVersionAdminApi[]> => {
  const response = await makeApiRequest(adminApi.songs.versions.$get);
  return response.map(parseDBDates) as SongVersionAdminApi[];
};

export const patchSongAdmin = async (
  adminApi: AdminApi,
  songId: string,
  songData: SongModificationSchema,
): Promise<SongDataDB> => {
  const modifiedSong = await makeApiRequest(() =>
    adminApi.songs[":songId"].$patch({
      param: { songId },
      json: songData,
    }),
  );
  return parseDBDates(modifiedSong);
};

export const deleteSongAdmin = async (
  adminApi: AdminApi,
  songId: string,
): Promise<SongDataDB> => {
  const deletedSong = await makeApiRequest(() =>
    adminApi.songs[":id"].$delete({
      param: { id: songId },
    }),
  );
  return parseDBDates(deletedSong);
};

export const songsWithCurrentVersionAdmin = async (
  adminApi: AdminApi,
): Promise<SongDataAdminApi[]> => {
  const songs = await makeApiRequest(adminApi.songs.withCurrentVersion.$get);
  return songs.map(parseDBDates) as SongDataAdminApi[];
};

export const patchVersionAdmin = async (
  adminApi: AdminApi,
  songId: string,
  versionId: string,
  versionData: ModifySongVersionSchema,
): Promise<SongVersionApi> => {
  const updatedVersion = await makeApiRequest(() =>
    adminApi.songs[":songId"].versions[":versionId"].$patch({
      param: { songId, versionId },
      json: { ...versionData },
    }),
  );
  return parseDBDates(updatedVersion);
};

export const deleteVersionAdmin = async (
  adminApi: AdminApi,
  songId: string,
  versionId: string,
  expectedRevision: number,
): Promise<SongVersionApi> => {
  const deletedVersion = await makeApiRequest(() =>
    adminApi.songs[":songId"].versions[":versionId"].$delete({
      param: { songId, versionId }, json: { expectedRevision },
    }),
  );
  return parseDBDates(deletedVersion);
};

export const resetVersionDB = async (adminApi: AdminApi) => {
  return await makeApiRequest(adminApi.songs["reset-songDB-version"].$post);
};

// --- Utility functions ---
export const buildSongDB = (
  songs: SongDataApi[],
  songbooks: Songbook[],
  userData: UserData,
): SongDB => {
  // Map of canonical songs for easy lookup/modification. Overlaid below with the
  // current user's pinned drafts where applicable.
  const songMap = new Map<string, SongDataApi>(
    songs.map((s) => [s.id, { ...s }]),
  );

  // Inject each songbook entry's server-resolved pinned draft (the user's own
  // pending edit, or a foreign draft they pinned — neither is in the global
  // list). `entry.song` is the one source for pinned drafts; canonical entries
  // leave the list song as-is. The saved key/capo is read live from the
  // favorites cache in useSongTranspose, not baked onto the song here.
  if (userData?.songbookEntries) {
    for (const entry of userData.songbookEntries.values()) {
      const sheet = songbookSheet(songMap.get(entry.songId), entry);
      if (sheet) songMap.set(entry.songId, sheet);
    }
  }

  // enrich with favorites and instantiate
  const songDatas = Array.from(songMap.values())
    .map((d) => ({
      ...d,
      isFavoriteByCurrentUser: userData?.favoriteIds.has(d.id),
    }))
    .map((enriched) => new SongData(enriched));

  // The public list can be half an hour old, so the person's own songbook always
  // shows their current favorites, once those are loaded.
  const user = userData?.profile;
  if (user && songbooks.some((s) => s.user === user.id)) {
    if (!userData.songbookMissing)
      songbooks = songbooks.map((s) => s.user === user.id ? { ...s, songIds: userData.favoriteIds } : s);
  } else if (user) {
    // Not public, so only they see it.
    songbooks = [
      ...songbooks,
      {
        user: user.id,
        image: user.image ?? "",
        name: user.nickname ?? "Yours",
        nickname: user.nickname,
        songIds: userData.favoriteIds,
      },
    ];
  }

  const languages: LanguageCount = songDatas.reduce((acc: LanguageCount, s) => {
    // map languages without paired flags to "other"
    const validLang: SongLanguage | undefined = isValidSongLanguage(s.language)
      ? s.language
      : "other";
    if (validLang) acc[validLang] = (acc[validLang] || 0) + 1;
    return acc;
  }, {} as LanguageCount);

  const songRanges = songDatas
    .map((s) => s.range?.semitones)
    .filter(Boolean) as number[];

  return {
    maxRange: songRanges.length > 0 ? Math.max(...songRanges) : undefined,
    languages,
    songs: songDatas,
    songbooks: songbooks.filter((s) => s.songIds.size > 0),
  };
};
