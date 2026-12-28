// Shared client/server contract for user administration and profile endpoints.
import { z } from "zod";
import type { UserDB } from "src/lib/db/schema";
import {
  NICKNAME_MAX_LENGTH,
  NICKNAME_REGEX,
  NICKNAME_RULES_MESSAGE,
  NICKNAME_TOO_LONG_MESSAGE,
} from "src/lib/nickname";

export type PaginatedResponse<T, K extends string> = {
  [key in K]: T;
} & {
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
    currentPage: number;
    totalPages: number;
  };
};

const nicknameSchema = z
  .string()
  .max(NICKNAME_MAX_LENGTH, NICKNAME_TOO_LONG_MESSAGE)
  .regex(NICKNAME_REGEX, NICKNAME_RULES_MESSAGE);

export const createUserSchema = z.object({
  name: z.string(),
  email: z.string().email(),
  emailVerified: z.boolean().optional(),
  image: z.string().optional().nullable(),
  // An empty nickname means none
  nickname: z
    .preprocess((val) => (typeof val === "string" ? val.trim() || null : val), nicknameSchema.nullable())
    .optional(),
  isTrusted: z.boolean().optional(),
  isAdmin: z.boolean().optional(),
  isFavoritesPublic: z.boolean().optional(),
});
export const updateUserSchema = createUserSchema.partial();

// Mirrors better-auth's default password bounds (minPasswordLength 8 /
// maxPasswordLength 128) so the admin form fails fast before hashing.
export const setUserPasswordSchema = z.object({
  newPassword: z.string().min(8).max(128),
});

export type CreateUserSchema = z.infer<typeof createUserSchema>;
export type UpdateUserSchema = z.infer<typeof updateUserSchema>;
export type SetUserPasswordSchema = z.infer<typeof setUserPasswordSchema>;

// Role filters map onto the boolean columns used for the stat-card counts.
export const USER_ROLE_FILTERS = ["admin", "trusted", "verified"] as const;
export type UserRoleFilter = (typeof USER_ROLE_FILTERS)[number];

export const USER_SORTS = ["name", "email", "createdAt", "lastLogin"] as const;
export type UserSort = (typeof USER_SORTS)[number];

export const userSearchSchema = z.object({
  search: z.string().optional(),
  role: z.enum(USER_ROLE_FILTERS).optional(),
  sort: z.enum(USER_SORTS).default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
  limit: z.coerce.number().min(1).max(100).default(50),
  offset: z.coerce.number().min(0).default(0),
});
export type UserSearchSchema = z.infer<typeof userSearchSchema>;

export type UsersResponse = PaginatedResponse<UserDB[], "users"> & {
  // `total` is the search-scoped count ignoring the role filter, so the stat
  // cards keep showing the full totals you can toggle between.
  counts: { total: number; admins: number; trusted: number; verified: number };
};

export const updateUserProfileSchema = z.object({
  name: z
    .string()
    .min(1, "Display name is required")
    .max(100, "Display name too long"),
  nickname: nicknameSchema.optional(),
  isFavoritesPublic: z.boolean(),
});

/**
 * Allowed avatar formats and their file extensions. SVG must never be here: it
 * can contain scripts, which would run for anyone who opens the file.
 */
export const AVATAR_EXTENSIONS: ReadonlyMap<string, string> = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/gif", "gif"],
  ["image/webp", "webp"],
]);

export type UserProfileDB = null | {
  id: string;
  name: string;
  nickname: string | null;
  email: string;
  image: string | null;
  isFavoritesPublic: boolean;
  isAdmin: boolean;
  isTrusted: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type ProfileUpdateData = {
  imageUrl?: string | null;
};
