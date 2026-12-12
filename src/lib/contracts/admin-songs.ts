// Shared client/server contract for the admin song and version endpoints.
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { song } from "src/lib/db/schema";
import { editorContentPatchSchema } from "./editor-schema";

export const songModificationSchema = createInsertSchema(song)
  .partial()
  .omit({ id: true, updatedAt: true, createdAt: true, currentVersionId: true });

// Schema for updating a version (if Admin wants to tweak it before approving)
export const modifySongVersionSchema = editorContentPatchSchema.extend({
  expectedRevision: z.number().int().positive(),
});

export type SongModificationSchema = z.infer<typeof songModificationSchema>;
export type ModifySongVersionSchema = z.infer<typeof modifySongVersionSchema>;
