import { z } from "zod";

/** D1 allows 100 parameters per query, and a change can need two. */
export const MAX_SONGBOOK_CHANGES = 50;

const songbookChangeSchema = z.object({
  songId: z.string(),
  /**
   * `add` carries the whole entry. `edit` carries only what changed, and doesn't
   * bring back a song that was removed on another device in the meantime.
   */
  kind: z.enum(["add", "edit", "remove"]),
  keyIndex: z.number().int().min(0).max(11).nullable().optional(),
  capo: z.number().int().nullable().optional(),
  pinnedVersionId: z.string().nullable().optional(),
  /** Milliseconds since the change. An age, because the device's clock can be wrong. */
  changedAgo: z.number(),
});

export const songbookChangesSchema = z.object({
  /** Whose songbook the app believes it is changing. */
  userId: z.string(),
  changes: z.array(songbookChangeSchema).max(MAX_SONGBOOK_CHANGES),
});

export type SongbookChangeApi = z.infer<typeof songbookChangeSchema>;
