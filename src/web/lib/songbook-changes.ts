import { notifyManager, queryOptions, skipToken, type QueryClient } from "@tanstack/react-query";
import { t } from "@lingui/core/macro";
import memoizeOne from "memoize-one";
import { toast } from "sonner";
import type { SongbookEntryApi, SongDataApi } from "src/lib/contracts/api-types";
import { ApiException, makeApiRequest } from "src/lib/contracts/jsend";
import { MAX_SONGBOOK_CHANGES, type SongbookChangeApi } from "src/lib/contracts/songbook";
import client from "src/worker/api-client";
import { getIsOnline, subscribeOnline } from "../hooks/use-is-online";
import { songQueryKeys } from "../services/song-query-keys";
import { accountRequest, accountUserId, isLoginExpired } from "./account";
import { quickRequest } from "./error-message";
import { showLoginExpired } from "./login-expired";
import { ACCOUNT_KEY, editWaitingChanges, readWaitingChanges, saveSentChanges } from "./offline-records";

/**
 * Every change of the songbook (songs, key, capo, saved version) waits here until
 * the server accepts it, online and offline alike:
 *
 * - The app shows the songbook from the server with the waiting changes on top.
 * - There is one waiting change per song, with the wanted result. Sending it twice
 *   does no harm, so whenever an answer is missing, it's sent again.
 * - The server compares when changes were made, and keeps the latest one.
 */
export type WaitingChange = Omit<SongbookChangeApi, "changedAgo"> & { changedAt: number };

/** Memory only: filled from the device, never from the server. */
export const waitingChangesQueryOptions = (userId?: string) =>
  queryOptions<WaitingChange[]>({ queryKey: songQueryKeys.waitingChanges(userId), queryFn: skipToken, staleTime: Infinity });

const inMemory = (cache: QueryClient, userId: string) =>
  cache.getQueryData<WaitingChange[]>(songQueryKeys.waitingChanges(userId)) ?? [];

// --- What the app shows -----------------------------------------------------

/** The text of a chosen version, if the app has it; the official one is in the catalog. */
function findSheet(cache: QueryClient, songId: string, versionId: string): SongDataApi | undefined {
  const official = cache.getQueryData<SongDataApi[]>(songQueryKeys.catalog)?.find(({ id }) => id === songId);
  if (official?.versionId === versionId) return undefined;
  return cache.getQueryData<SongDataApi>(songQueryKeys.sheet(songId, versionId)) ??
    cache.getQueriesData<SongbookEntryApi[]>({ queryKey: songQueryKeys.songbooks })
      .flatMap(([, entries]) => entries ?? []).find(({ song }) => song?.versionId === versionId)?.song;
}

/** Remembers the last result, so that components sharing it don't render again. */
export const withWaitingChanges = memoizeOne((
  cache: QueryClient,
  entries: SongbookEntryApi[] | undefined,
  changes: WaitingChange[] | undefined,
) => {
  if (!entries || !changes?.length) return entries;
  const result = new Map(entries.map((entry) => [entry.songId, entry]));
  for (const { songId, kind, keyIndex, capo, pinnedVersionId } of changes) {
    const saved = result.get(songId);
    if (kind === "remove") result.delete(songId);
    // An edit of a song that was removed on another device is dropped by the server too.
    if (kind === "remove" || (kind === "edit" && !saved)) continue;
    const entry: SongbookEntryApi = {
      ...(kind === "edit" && saved ? saved : { songId, keyIndex: null, capo: null, pinnedVersionId: null }),
      ...(keyIndex !== undefined && { keyIndex }), ...(capo !== undefined && { capo }),
      ...(pinnedVersionId !== undefined && { pinnedVersionId }),
    };
    const song = entry.pinnedVersionId === (saved?.pinnedVersionId ?? null) ? saved?.song
      : entry.pinnedVersionId ? findSheet(cache, songId, entry.pinnedVersionId) : undefined;
    result.set(songId, { ...entry, song });
  }
  return [...result.values()];
});

/** The songbook to show, read without subscribing to changes. */
export const getSongbook = (cache: QueryClient, userId: string) =>
  withWaitingChanges(cache, cache.getQueryData<SongbookEntryApi[]>(songQueryKeys.userFavorites(userId)),
    cache.getQueryData<WaitingChange[]>(songQueryKeys.waitingChanges(userId)));

// --- Making a change --------------------------------------------------------

function addChange(changes: WaitingChange[], change: WaitingChange): WaitingChange[] {
  const previous = changes.find(({ songId }) => songId === change.songId);
  if (change.kind === "edit" && previous?.kind === "remove") return changes;
  // The time also tells versions of a change apart, so it must always grow.
  const changedAt = Math.max(change.changedAt, (previous?.changedAt ?? 0) + 1);
  const merged = change.kind === "edit" && previous ? { ...previous, ...change, kind: previous.kind } : change;
  return [...changes.filter((other) => other !== previous), { ...merged, changedAt }];
}

let writing = 0;
/** The disk refused the last change (it may be full), so memory knows more. */
let onlyInMemory = false;
let announced = false;

/** Shows the change right away, keeps it on the device and sends it soon. */
export async function changeSongbook(cache: QueryClient, userId: string, change: Omit<WaitingChange, "changedAt">) {
  const made = { ...change, changedAt: Date.now() };
  const queryKey = songQueryKeys.waitingChanges(userId);
  cache.setQueryData<WaitingChange[]>(queryKey, (changes = []) => addChange(changes, made));
  if (!announced && (isLoginExpired(cache) || !getIsOnline())) {
    announced = true;
    if (isLoginExpired(cache)) showLoginExpired();
    else toast.info(t`You’re offline. Changes to your songbook will be saved once you’re back online.`, { id: "songbook-waiting" });
  }
  sendSoon(cache);

  writing++;
  const saved = await editWaitingChanges(userId, (changes) => onlyInMemory ? inMemory(cache, userId) : addChange(changes, made));
  onlyInMemory = !saved;
  // Meanwhile, another tab may have changed something too. After the last write,
  // the device has everything.
  if (--writing === 0 && saved) cache.setQueryData(queryKey, saved);
}

// --- Sending ----------------------------------------------------------------

const SEND_DELAY_MS = 2_000;
const RETRY_DELAY_MS = 60_000;
let timer: ReturnType<typeof setTimeout> | undefined;
let sending: Promise<void> | undefined;

function sendSoon(cache: QueryClient, delay = SEND_DELAY_MS) {
  clearTimeout(timer);
  timer = setTimeout(() => void sendSongbookChanges(cache), delay);
}

const canSend = (cache: QueryClient) =>
  !!accountUserId(cache) && !isLoginExpired(cache) && getIsOnline();

async function finish(cache: QueryClient, userId: string, sent: WaitingChange[], entries?: SongbookEntryApi[]) {
  const wasSent = (change: WaitingChange) =>
    sent.some(({ songId, changedAt }) => songId === change.songId && changedAt === change.changedAt);
  const isLeft = (change: WaitingChange) => !wasSent(change);
  await saveSentChanges(userId, isLeft, entries);
  if (accountUserId(cache) !== userId) return;
  notifyManager.batch(() => {
    if (entries) cache.setQueryData(songQueryKeys.userFavorites(userId), entries);
    cache.setQueryData<WaitingChange[]>(songQueryKeys.waitingChanges(userId), (changes = []) => changes.filter(isLeft));
  });
}

async function sendBatch(cache: QueryClient, userId: string, changes: WaitingChange[], keepalive = false) {
  const lost = () => toast.error(
    t`Some changes to your songbook couldn’t be saved, because the song or version doesn’t exist anymore.`, { id: "songbook-lost" });
  try {
    const { entries, gone } = await accountRequest(cache, () => makeApiRequest(() => client.api.favorites.changes.$post(
      { json: { userId, changes: changes.map(({ changedAt, ...change }) => ({ ...change, changedAgo: Date.now() - changedAt })) } },
      { init: { ...quickRequest().init, keepalive } },
    )));
    await finish(cache, userId, changes, entries);
    announced = false;
    if (gone.length) lost();
  } catch (error) {
    if (!(error instanceof ApiException) || error.code !== "VALIDATION_ERROR") throw error;
    // The server will never accept these, so they mustn't block the others.
    console.error("The server refused changes of the songbook:", error, changes);
    await finish(cache, userId, changes);
    lost();
  }
}

/** The disk also knows what other tabs have changed or sent. */
const waitingFor = async (cache: QueryClient, userId: string) =>
  (onlyInMemory ? undefined : await readWaitingChanges(userId)) ?? inMemory(cache, userId);

async function sendAll(cache: QueryClient) {
  // If the device can't save what has been sent, it would wait forever.
  const sent = new Set<string>();
  const id = ({ songId, changedAt }: WaitingChange) => `${songId} ${changedAt}`;
  for (;;) {
    const userId = accountUserId(cache);
    if (!userId || !canSend(cache)) return;
    const changes = (await waitingFor(cache, userId)).filter((change) => !sent.has(id(change))).slice(0, MAX_SONGBOOK_CHANGES);
    if (!changes.length) return;
    await sendBatch(cache, userId, changes);
    changes.forEach((change) => sent.add(id(change)));
  }
}

/** Sends what is waiting, one request and one tab at a time. Never rejects. */
export function sendSongbookChanges(cache: QueryClient): Promise<void> {
  clearTimeout(timer);
  const run = async () => {
    try {
      await sendAll(cache);
    } catch (error) {
      console.warn("Couldn't send changes of the songbook, they stay on the device", error);
      // After a refused login they wait for the next one (startSendingChanges).
      if (!(error instanceof ApiException) || ![401, 409].includes(error.status)) sendSoon(cache, RETRY_DELAY_MS);
    }
  };
  const next: Promise<void> = (sending ?? Promise.resolve())
    .then(async () => { await (navigator.locks ? navigator.locks.request("zpevnik-songbook-changes", run) : run()); })
    .finally(() => { if (sending === next) sending = undefined; });
  return sending = next;
}

/** Tries to send everything and returns how many changes are still waiting. */
export async function countUnsentChanges(cache: QueryClient) {
  const userId = accountUserId(cache);
  if (!userId) return 0;
  await sendSongbookChanges(cache);
  return (await waitingFor(cache, userId)).length;
}

/** Sends at start, after logging in, after reconnecting and on returning to the app. */
export function startSendingChanges(cache: QueryClient) {
  const send = () => { if (canSend(cache)) void sendSongbookChanges(cache); };
  subscribeOnline(send);
  // The account appears when the saved data is loaded, or after logging in.
  let account: string | undefined;
  cache.getQueryCache().subscribe(({ query }) => {
    if (query.queryKey[0] !== ACCOUNT_KEY[0]) return;
    const previous = account;
    account = isLoginExpired(cache) ? undefined : accountUserId(cache);
    if (account !== previous) send();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") return send();
    // The page may be about to close, so there's no time for the usual way.
    // If this gets no answer, the changes are still on the device.
    const userId = accountUserId(cache);
    const changes = userId ? inMemory(cache, userId) : [];
    if (!userId || !changes.length || sending || !canSend(cache)) return;
    clearTimeout(timer);
    const next: Promise<void> = sendBatch(cache, userId, changes.slice(0, MAX_SONGBOOK_CHANGES), true)
      .catch(() => sendSoon(cache, RETRY_DELAY_MS))
      .finally(() => { if (sending === next) sending = undefined; });
    sending = next;
  });
}
