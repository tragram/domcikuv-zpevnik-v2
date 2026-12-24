import type { QueryKey } from "@tanstack/react-query";
import type { SongbookEntryApi, SongDataApi } from "src/lib/contracts/api-types";
import { songQueryKeys } from "../services/song-query-keys";
import { storageAvailable, transact, type Records } from "./offline-store";
import type { WaitingChange } from "./songbook-changes";

/**
 * What the app keeps on the device, and the rules for changing it:
 *
 * 1. Only a complete answer from the server replaces a record. A failed request
 *    never touches it, so "couldn't find out" can't turn into "empty".
 * 2. Only data passed to a function below is saved. Everything else (admin
 *    tables, searches, live sharing…) lives in memory only.
 * 3. Records with an `owner` belong to an account. They are written only while
 *    that account is logged in, and disappear when it logs out.
 * 4. Of two answers, the one requested later wins, also between tabs. The
 *    functions return the winner, so memory shows the same thing as the disk.
 * 5. Changes of the songbook that the server doesn't have yet are the only data
 *    that exists nowhere else. Only sending them or logging out deletes them.
 *
 * To save another query, use `download` as its queryFn.
 */

const FORMAT = 1;

export interface SavedRecord<T = unknown> {
  /** Readers skip formats they don't know; the next download replaces them. */
  format: typeof FORMAT;
  queryKey: QueryKey;
  data: T;
  /** Id of the account the data belongs to; none if anyone may see it. */
  owner?: string;
  requestedAt: number;
  savedAt: number;
  /** Only with the songs, so that neither can be ahead of the other. */
  sync?: CatalogSync;
}

/** How far the saved songs are synced. */
export interface CatalogSync {
  /** The server's version of the whole catalog; a new one means a full download. */
  version: string;
  /** Server time up to which all changes are included. */
  lastUpdate: string;
  /** Device time of the last full download. */
  fullAt: number;
}

/**
 * Whose data is on the device; `null` after logging out. `expired` when the server
 * no longer knows the login: the data stays, but only the server can change it.
 */
export type Account<U extends { id: string } = { id: string }> = { user: U; expired?: true } | null;

export const recordName = (queryKey: QueryKey) => JSON.stringify(queryKey);
export const ACCOUNT_KEY = ["session"] as const;
const ACCOUNT = recordName(ACCOUNT_KEY);
const CATALOG = recordName(songQueryKeys.catalog);

// Things opened along the way; the ones downloaded longest ago are dropped.
const LIMITS: Record<string, number> = {
  [songQueryKeys.sheets[0]]: 100,
  [songQueryKeys.versions[0]]: 100,
  [songQueryKeys.songbooks[0]]: 10,
};

/** A failing disk must not stop the app: it then works from memory. */
async function withStorage<T>(fallback: T, access: () => Promise<T>): Promise<T> {
  if (!storageAvailable()) return fallback;
  try {
    return await access();
  } catch (error) {
    console.warn("Couldn't use the offline storage", error);
    return fallback;
  }
}

/** Ignores times in the future, left behind by a device whose clock was wrong. */
const isNewer = (stored: SavedRecord | undefined, requestedAt: number) =>
  !!stored && stored.requestedAt > requestedAt && stored.requestedAt <= Date.now();

async function isLoggedIn(records: Records, userId: string) {
  const account = (await records.get<SavedRecord<Account>>(ACCOUNT))?.data;
  return account?.user.id === userId && !account.expired;
}

type Download = Pick<SavedRecord, "owner" | "sync"> & {
  /** When the request was sent, not when the answer came. */
  requestedAt: number;
};

const setRecord = (records: Records, queryKey: QueryKey, data: unknown, download: Download) =>
  records.set(recordName(queryKey), { format: FORMAT, queryKey, data, savedAt: Date.now(), ...download } satisfies SavedRecord);

async function dropOldest(records: Records, root: string) {
  const limit = LIMITS[root];
  if (!limit) return;
  const names = (await records.names()).filter((name) => name.startsWith(`["${root}",`));
  if (names.length <= limit) return;
  const saved = await Promise.all(names.map(async (name) => ({ name, at: (await records.get<SavedRecord>(name))?.savedAt ?? 0 })));
  for (const { name } of saved.sort((a, b) => b.at - a.at).slice(limit)) records.remove(name);
}

/** Saves a complete answer and returns the data to show. */
export const saveDownload = <T>(queryKey: QueryKey, data: T, { requestedAt, owner, sync }: Download): Promise<T> =>
  withStorage(data, () => transact("readwrite", async (records) => {
    const stored = await records.get<SavedRecord<T>>(recordName(queryKey));
    if (isNewer(stored, requestedAt)) return stored!.data;
    if (owner !== undefined && !(await isLoggedIn(records, owner))) return data;
    setRecord(records, queryKey, data, { requestedAt, ...(owner !== undefined && { owner }), ...(sync && { sync }) });
    await dropOldest(records, String(queryKey[0]));
    return data;
  }));

/** Sends a request, saves its answer and returns the data to show. */
export async function download<T>(queryKey: QueryKey, request: () => Promise<T>, owner?: string): Promise<T> {
  const requestedAt = Date.now();
  return saveDownload(queryKey, await request(), { requestedAt, owner });
}

/** After the server confirmed that it's gone or not accessible. */
export const removeDownload = (queryKey: QueryKey) =>
  withStorage(undefined, () => transact("readwrite", async (records) => records.remove(recordName(queryKey))));

// --- Account ----------------------------------------------------------------

const isWaitingChanges = (name: string) => name.startsWith(`["${songQueryKeys.songbookChanges[0]}",`);

/**
 * Changes waiting for someone who didn't log out themselves stay (someone else
 * logged in after their login expired): they're sent when that person comes back.
 */
async function removeAccountData(records: Records, loggedOut?: string) {
  for (const name of await records.names()) {
    const owner = (await records.get<SavedRecord>(name))?.owner;
    if (owner !== undefined && (owner === loggedOut || !isWaitingChanges(name))) records.remove(name);
  }
}

/**
 * Saves who the server says is logged in and returns the account to show. When it
 * no longer knows the login, the account's data stays until someone logs out.
 */
export function saveAccount<U extends { id: string }>(user: U | null, requestedAt: number): Promise<Account<U>> {
  const answer = user && { user };
  return withStorage<Account<U>>(answer, () => transact("readwrite", async (records) => {
    const stored = await records.get<SavedRecord<Account<U>>>(ACCOUNT);
    const previous = stored?.data ?? null;
    if (isNewer(stored, requestedAt)) return previous;
    if (user && previous && previous.user.id !== user.id) await removeAccountData(records);
    const account = answer ?? (previous && { ...previous, expired: true as const });
    setRecord(records, ACCOUNT_KEY, account, { requestedAt });
    return account;
  }));
}

/** After logging out. The empty record also stops answers that are still on their way. */
export const forgetAccount = () =>
  withStorage(undefined, () => transact("readwrite", async (records) => {
    const account = await records.get<SavedRecord<Account>>(ACCOUNT);
    await removeAccountData(records, account?.data?.user.id);
    setRecord(records, ACCOUNT_KEY, null, { requestedAt: Date.now() });
  }));

// --- Changes of the songbook (see songbook-changes.ts) -----------------------

const waitingChanges = async (records: Records, userId: string) =>
  (await records.get<SavedRecord<WaitingChange[]>>(recordName(songQueryKeys.waitingChanges(userId))))?.data ?? [];

/** Undefined if the device can't be read. */
export const readWaitingChanges = (userId: string) =>
  withStorage(undefined, () => transact("readonly", (records) => waitingChanges(records, userId)));

async function setWaitingChanges(records: Records, userId: string, changes: WaitingChange[]) {
  setRecord(records, songQueryKeys.waitingChanges(userId), changes, { requestedAt: Date.now(), owner: userId });
  return changes;
}

/** Allowed with an expired login too. Returns the result, or undefined if it wasn't saved. */
export const editWaitingChanges = (userId: string, edit: (changes: WaitingChange[]) => WaitingChange[]) =>
  withStorage(undefined, () => transact("readwrite", async (records) => {
    const account = await records.get<SavedRecord<Account>>(ACCOUNT);
    if (account?.data?.user.id !== userId) return undefined;
    return setWaitingChanges(records, userId, edit(await waitingChanges(records, userId)));
  }));

/**
 * After the server answered with the songbook that includes the sent changes. The
 * answer counts as requested now: a refresh that is still running may have been
 * answered before the server got the changes.
 */
export const saveSentChanges = (userId: string, isLeft: (change: WaitingChange) => boolean, entries?: SongbookEntryApi[]) =>
  withStorage(undefined, () => transact("readwrite", async (records) => {
    // Unless someone logged out in the meantime.
    if (!(await isLoggedIn(records, userId))) return;
    if (entries) setRecord(records, songQueryKeys.userFavorites(userId), entries, { requestedAt: Date.now(), owner: userId });
    await setWaitingChanges(records, userId, (await waitingChanges(records, userId)).filter(isLeft));
  }));

// --- Songs ------------------------------------------------------------------

export const readCatalog = () =>
  withStorage(undefined, () => transact("readonly", async (records) => {
    const saved = await records.get<SavedRecord<SongDataApi[]>>(CATALOG);
    return saved?.format === FORMAT && saved.sync ? { songs: saved.data, sync: saved.sync } : undefined;
  }));

/** For repairs: starts again from freshly downloaded songs. Failures are reported. */
export const replaceEverything = (songs: SongDataApi[], songsDownload: Download) =>
  transact("readwrite", async (records) => {
    for (const name of await records.names()) if (!isWaitingChanges(name)) records.remove(name);
    setRecord(records, songQueryKeys.catalog, songs, songsDownload);
  });

// --- Reading ----------------------------------------------------------------

/** Reads the chosen records. Throws if the storage can't be read. */
export const readRecords = (select: (name: string) => boolean = () => true) =>
  transact("readonly", async (records) => {
    const names = (await records.names()).filter(select);
    const found = await Promise.all(names.map((name) => records.get<SavedRecord>(name)));
    return found.filter((record): record is SavedRecord => record?.format === FORMAT && !!record.queryKey);
  });
