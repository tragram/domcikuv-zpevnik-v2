import { and, asc, count, desc, eq, like, ne, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { AppDatabase } from "src/lib/db/database";
import { user, UserDB } from "src/lib/db/schema";
import { moveToTrashR2 } from "./illustration-helpers";
import type { auth } from "src/worker/auth";
import {
  AVATAR_EXTENSIONS,
  type CreateUserSchema,
  type UpdateUserSchema,
  type UserRoleFilter,
  type UserSearchSchema,
  type UsersResponse,
} from "src/lib/contracts/users";

const ROLE_CONDITIONS: Record<UserRoleFilter, ReturnType<typeof eq>> = {
  admin: eq(user.isAdmin, true),
  trusted: eq(user.isTrusted, true),
  verified: eq(user.emailVerified, true),
};

const SORT_COLUMNS = {
  name: sql`lower(${user.name})`,
  email: sql`lower(${user.email})`,
  createdAt: user.createdAt,
  lastLogin: user.lastLogin,
};

/** Nicknames are the address of a shared session, so each can be used only once. */
export const isNicknameTaken = async (db: AppDatabase, nickname: string, exceptUserId?: string) =>
  !!(await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.nickname, nickname), exceptUserId ? ne(user.id, exceptUserId) : undefined))
    .get());

const refuseTakenNickname = async (db: AppDatabase, nickname?: string | null, exceptUserId?: string) => {
  if (nickname && await isNicknameTaken(db, nickname, exceptUserId)) {
    throw new HTTPException(409, { message: "This nickname is already taken" });
  }
};

export const getUsers = async (
  db: AppDatabase,
  { search, limit, offset, role, sort, order }: UserSearchSchema,
): Promise<UsersResponse> => {
  // Build where clause for search
  let searchClause = undefined;
  if (search && search.trim()) {
    const searchTerm = `%${search.trim()}%`;
    searchClause = or(
      like(user.name, searchTerm),
      like(user.email, searchTerm),
      like(user.nickname, searchTerm),
    );
  }

  // Counts respect the same search filter as the list, so they stay in sync
  // with pagination.total (and equal global totals when not searching).
  const withSearch = (condition: ReturnType<typeof eq>) =>
    searchClause ? and(searchClause, condition) : condition;

  // The list and its pagination total also honour the active role filter; the
  // stat-card counts deliberately do not, so they always show the full totals.
  const roleClause = role ? ROLE_CONDITIONS[role] : undefined;
  const listClause =
    roleClause && searchClause
      ? and(searchClause, roleClause)
      : (roleClause ?? searchClause);

  // The id keeps the pages stable when the sorted values are equal.
  const orderBy = [(order === "asc" ? asc : desc)(SORT_COLUMNS[sort]), asc(user.id)];

  // Execute queries with proper where clause handling
  const [
    users,
    listCountResult,
    totalCountResult,
    adminCountResult,
    trustedCountResult,
    verifiedCountResult,
  ] = await Promise.all([
    db
      .select()
      .from(user)
      .where(listClause)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset),

    // Count for pagination (search + role).
    listClause
      ? db.select({ count: count() }).from(user).where(listClause)
      : db.select({ count: count() }).from(user),

    // Search-scoped total (role-independent) for the "Users" stat card.
    searchClause
      ? db.select({ count: count() }).from(user).where(searchClause)
      : db.select({ count: count() }).from(user),

    db
      .select({ count: count() })
      .from(user)
      .where(withSearch(ROLE_CONDITIONS.admin)),
    db
      .select({ count: count() })
      .from(user)
      .where(withSearch(ROLE_CONDITIONS.trusted)),
    db
      .select({ count: count() })
      .from(user)
      .where(withSearch(ROLE_CONDITIONS.verified)),
  ]);

  const listCount = listCountResult[0]?.count ?? 0;
  return {
    users,
    pagination: {
      total: listCount,
      limit,
      offset,
      hasMore: offset + limit < listCount,
      currentPage: Math.floor(offset / limit) + 1,
      totalPages: Math.ceil(listCount / limit),
    },
    counts: {
      total: totalCountResult[0]?.count ?? 0,
      admins: adminCountResult[0]?.count ?? 0,
      trusted: trustedCountResult[0]?.count ?? 0,
      verified: verifiedCountResult[0]?.count ?? 0,
    },
  };
};

export const createUser = async (
  db: AppDatabase,
  userData: CreateUserSchema,
): Promise<UserDB> => {
  // If email is being updated, check for duplicates
  if (userData.email) {
    const emailExists = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, userData.email))
      .limit(1);

    if (emailExists.length > 0) {
      throw new HTTPException(409, { message: "A user with this email already exists" });
    }
  }

  await refuseTakenNickname(db, userData.nickname);

  const newUser = await db
    .insert(user)
    .values({
      ...userData,
      id: crypto.randomUUID(),
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();

  return newUser[0];
};

export const getUser = async (
  db: AppDatabase,
  userId: string,
): Promise<UserDB | undefined> => {
  // Basic UUID validation
  if (!userId || userId.length < 10) {
    throw new HTTPException(400, { message: "Invalid user ID format" });
  }

  const userData = await db
    .select()
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  return userData[0];
};

export const updateUser = async (
  db: AppDatabase,
  userId: string,
  userData: UpdateUserSchema,
  currentUserId: string,
): Promise<UserDB> => {
  // Basic UUID validation
  if (!userId || userId.length < 10) {
    throw new HTTPException(400, { message: "Invalid user ID format" });
  }

  // Check if user exists
  const existingUser = await getUser(db, userId);

  if (!existingUser) {
    throw new HTTPException(404, { message: "User not found" });
  }

  // be careful about changing the user themselves
  if (userId === currentUserId) {
    if (userData.isAdmin !== undefined && !userData.isAdmin) {
      throw new HTTPException(403, { message: "You cannot remove your own admin privileges" });
    }
  }

  // If email is being updated, check for duplicates
  if (userData.email) {
    const emailExists = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, userData.email))
      .limit(1);

    if (emailExists.length > 0 && emailExists[0].id !== userId) {
      throw new HTTPException(409, { message: "A user with this email already exists" });
    }
  }

  await refuseTakenNickname(db, userData.nickname, userId);

  await db
    .update(user)
    .set({
      ...userData,
      updatedAt: new Date(),
    })
    .where(eq(user.id, userId));

  // Return the updated user
  const updatedUser = await getUser(db, userId);
  return updatedUser!;
};

/**
 * Sets (or resets) a user's email/password credential as an admin.
 *
 * Hashing goes through better-auth's own context so the stored hash matches
 * what the login flow expects. Users who only ever signed in via a social
 * provider have no "credential" account row, so we link one instead of a no-op
 * update (better-auth's updatePassword only touches existing credential rows).
 *
 * All of the target user's existing sessions are revoked afterwards so an old
 * (or compromised) session can't outlive the password it was created under.
 */
export const setUserPassword = async (
  authInstance: ReturnType<typeof auth>,
  db: AppDatabase,
  userId: string,
  newPassword: string,
): Promise<UserDB> => {
  if (!userId || userId.length < 10) {
    throw new HTTPException(400, { message: "Invalid user ID format" });
  }

  const existingUser = await getUser(db, userId);
  if (!existingUser) {
    throw new HTTPException(404, { message: "User not found" });
  }

  const ctx = await authInstance.$context;
  const hashedPassword = await ctx.password.hash(newPassword);

  const accounts = await ctx.internalAdapter.findAccountByUserId(userId);
  const hasCredential = accounts.some((a) => a.providerId === "credential");

  if (hasCredential) {
    await ctx.internalAdapter.updatePassword(userId, hashedPassword);
  } else {
    await ctx.internalAdapter.linkAccount({
      accountId: userId,
      providerId: "credential",
      userId,
      password: hashedPassword,
    });
  }

  // Sessions are validated against the DB on every request, so dropping the
  // rows forces the user to re-authenticate with the new password.
  await ctx.internalAdapter.deleteSessions(userId);

  return existingUser;
};

export const deleteUser = async (
  db: AppDatabase,
  userId: string,
  currentUserId: string,
): Promise<UserDB> => {
  // Basic UUID validation
  if (!userId || userId.length < 10) {
    throw new HTTPException(400, { message: "Invalid user ID format" });
  }

  // Prevent self-deletion
  if (userId === currentUserId) {
    throw new HTTPException(403, { message: "You cannot delete your own account" });
  }

  // Check if user exists and get additional info
  const existingUser = await getUser(db, userId);

  if (!existingUser) {
    throw new HTTPException(404, { message: "User not found" });
  }

  // disallow deletion of admins
  if (existingUser.isAdmin) {
    throw new HTTPException(403, {
      message: "Cannot delete an administrator. Remove their admin privileges first",
    });
  }
  await db.delete(user).where(eq(user.id, userId));

  return existingUser;
};

export const getUserProfile = async (db: AppDatabase, userId: string) => {
  const result = await db
    .select({
      id: user.id,
      name: user.name,
      nickname: user.nickname,
      email: user.email,
      image: user.image,
      isFavoritesPublic: user.isFavoritesPublic,
      isAdmin: user.isAdmin,
      isTrusted: user.isTrusted,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  return result[0];
};

export const updateAvatar = async (
  db: AppDatabase,
  R2_BUCKET: R2Bucket,
  R2_URL: string,
  userData: Awaited<ReturnType<typeof getUserProfile>>,
  avatarFile: File,
) => {
  const fileExtension = AVATAR_EXTENSIONS.get(avatarFile.type);
  if (!fileExtension) throw new HTTPException(400, { message: "Unsupported image format" });
  const fileName = `avatars/${userData.id}-${
    userData.nickname
  }-${Date.now()}.${fileExtension}`;
  // convert file to ArrayBuffer for R2
  const arrayBuffer = await avatarFile.arrayBuffer();

  // Upload to R2
  await R2_BUCKET.put(fileName, arrayBuffer, {
    httpMetadata: {
      contentType: avatarFile.type,
    },
  });
  const imageUrl = `${R2_URL}/${fileName}`;
  await db
    .update(user)
    .set({
      image: imageUrl,
      updatedAt: new Date(),
    })
    .where(eq(user.id, userData.id));
  return imageUrl;
};

export const deleteAvatar = async (
  db: AppDatabase,
  userId: string,
  R2_BUCKET: R2Bucket,
  CLOUDFLARE_R2_URL: string,
  fileName?: string,
) => {
  let oldFileName = fileName;
  if (!oldFileName) {
    const oldImage = await db
      .select({ url: user.image })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    if (oldImage.length > 0 && oldImage[0].url) {
      oldFileName = oldImage[0].url;
    } else {
      return null;
    }
  }

  // make sure the URL contains the correct bucket URL
  const prefix = `${CLOUDFLARE_R2_URL}/`;

  if (oldFileName.startsWith(prefix)) {
    oldFileName = oldFileName.slice(prefix.length);
    await moveToTrashR2(R2_BUCKET, oldFileName);
  }

  // Generate the public URL
  await db
    .update(user)
    .set({
      image: null,
      updatedAt: new Date(),
    })
    .where(eq(user.id, userId));
};
