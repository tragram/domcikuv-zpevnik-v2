import { and, eq, inArray, lte, or, sql } from "drizzle-orm";
import { AppDatabase } from "src/lib/db/database";
import { song, songVersion, user, userFavoriteSongs } from "src/lib/db/schema";
import { HTTPException } from "hono/http-exception";
import { SongbookEntryApi } from "src/lib/contracts/api-types";
import type { SongbookChangeApi } from "src/lib/contracts/songbook";
import { getPinnedAlternatives } from "./song-helpers";

export const getOwnSongbookEntries = async (
  db: AppDatabase,
  userId: string,
): Promise<SongbookEntryApi[]> => {
  const result = await db
    .select({
      songId: userFavoriteSongs.songId,
      pinnedVersionId: userFavoriteSongs.pinnedVersionId,
      keyIndex: userFavoriteSongs.keyIndex,
      capo: userFavoriteSongs.capo,
    })
    .from(userFavoriteSongs)
    .where(eq(userFavoriteSongs.userId, userId));

  if (!result.some(entry => entry.pinnedVersionId)) return result;
  const alternatives = await getPinnedAlternatives(db, userId);
  return result.map(entry => {
    const sheet = entry.pinnedVersionId && alternatives.get(entry.pinnedVersionId);
    return sheet && sheet.id === entry.songId ? { ...entry, song: sheet } : entry;
  });
};

/**
 * Another user's songbook entries, but only if they've made their songbook
 * public — used to show their key/capo/version when a viewer browses it. Pinned
 * drafts carry a resolved `song`; canonical entries are resolved client-side
 * from the global list. Returns [] for private or unknown users.
 */
export const getPublicSongbookEntries = async (
  db: AppDatabase,
  ownerId: string,
): Promise<SongbookEntryApi[]> => {
  const owner = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.id, ownerId), eq(user.isFavoritesPublic, true)))
    .get();
  if (!owner) return [];

  return getOwnSongbookEntries(db, ownerId);
};

type EntryFields = {
  pinnedVersionId?: string | null;
  keyIndex?: number | null;
  capo?: number | null;
};

const { changedAt, changedBy } = userFavoriteSongs;
const isEntry = (userId: string, songId: string) =>
  and(eq(userFavoriteSongs.userId, userId), eq(userFavoriteSongs.songId, songId));

/**
 * Applies changes from the app, which can be days old. An entry that was changed
 * later on another device stays as it is. The same login sends its changes in
 * order, so its next one always counts: the times are estimates that include the
 * duration of the request, and a slow request would seem newer than what follows.
 *
 * Returns the ids of songs that no longer exist, or whose chosen version doesn't.
 */
export const applySongbookChanges = async (
  db: AppDatabase,
  userId: string,
  changes: SongbookChangeApi[],
  loginId: string,
) => {
  const now = Date.now();
  const saved = changes.filter(({ kind }) => kind !== "remove");
  const versionIds = saved.flatMap(({ pinnedVersionId }) => pinnedVersionId ?? []);
  const songs = saved.length ? await db.select({ id: song.id }).from(song)
    .where(and(inArray(song.id, saved.map(({ songId }) => songId)), eq(song.deleted, false))) : [];
  const versions = versionIds.length ? await db.select({ id: songVersion.id, songId: songVersion.songId, status: songVersion.status })
    .from(songVersion).where(inArray(songVersion.id, versionIds)) : [];
  const songIds = new Set(songs.map(({ id }) => id));
  const versionSongs = new Map(versions.filter(({ status }) => status !== "deleted").map((version) => [version.id, version.songId]));
  const isGone = ({ songId, pinnedVersionId }: SongbookChangeApi) =>
    !songIds.has(songId) || (!!pinnedVersionId && versionSongs.get(pinnedVersionId) !== songId);
  const gone = saved.filter(isGone);

  const statements = changes.filter((change) => !gone.includes(change)).map((change) => {
    const { songId, kind, keyIndex, capo, pinnedVersionId } = change;
    const at = now - Math.max(0, Math.round(change.changedAgo));
    const isLatest = or(lte(changedAt, at), eq(changedBy, loginId));
    const mark = { changedAt: sql`max(${changedAt}, ${at})`, changedBy: loginId };
    if (kind === "remove") return db.delete(userFavoriteSongs).where(and(isEntry(userId, songId), isLatest));
    if (kind === "edit") return db.update(userFavoriteSongs)
      .set({ keyIndex, capo, pinnedVersionId, ...mark }).where(and(isEntry(userId, songId), isLatest));
    const entry = { keyIndex: keyIndex ?? null, capo: capo ?? null, pinnedVersionId: pinnedVersionId ?? null };
    return db.insert(userFavoriteSongs)
      .values({ userId, songId, ...entry, changedAt: at, changedBy: loginId })
      .onConflictDoUpdate({
        target: [userFavoriteSongs.userId, userFavoriteSongs.songId], set: { ...entry, ...mark }, setWhere: isLatest,
      });
  });
  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);
  return gone.map(({ songId }) => songId);
};

/**
 * Sets the caller's personal pin / key / capo for a song right now, creating the
 * songbook (favorite) row if it doesn't exist yet. Only the fields present in
 * `patch` are changed. Used to pin a freshly created version to the editor's
 * songbook, and by app versions from before the queue of changes.
 */
export const setSongbookEntry = async (
  db: AppDatabase,
  userId: string,
  songId: string,
  patch: EntryFields,
) => {
  const parent = await db.query.song.findFirst({ where: and(eq(song.id, songId), eq(song.deleted, false)), columns: { id: true } });
  if (!parent) throw new HTTPException(404, { message: "Song not found" });
  if (patch.pinnedVersionId) {
    const version = await db.query.songVersion.findFirst({ where: and(eq(songVersion.id, patch.pinnedVersionId), eq(songVersion.songId, songId)), columns: { status: true } });
    if (!version || version.status === "deleted") throw new HTTPException(400, { message: "Choose an available version of this song." });
  }
  const change = { ...patch, changedAt: Date.now(), changedBy: null };
  const insert = db.insert(userFavoriteSongs).values({ userId, songId, ...change });
  // Without a patch, being in the songbook is all that's asked for.
  await (Object.keys(patch).length === 0 ? insert.onConflictDoNothing() : insert.onConflictDoUpdate({
    target: [userFavoriteSongs.userId, userFavoriteSongs.songId], set: change,
  }));
};

export const removeFavorite = async (
  db: AppDatabase,
  userId: string,
  songId: string
) => {
  await db
    .delete(userFavoriteSongs)
    .where(isEntry(userId, songId));
};
