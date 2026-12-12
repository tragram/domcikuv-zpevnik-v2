// Shared client/server contract for the illustration and illustration-prompt
// endpoints: request schemas validated by the worker and used by the admin forms.
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { illustrationPrompt } from "src/lib/db/schema";
import {
  IMAGE_MODELS_API,
  SUMMARY_MODELS_API,
  SUMMARY_PROMPT_VERSIONS,
} from "./image-generation";

const booleanFormField = z
  .union([z.string(), z.boolean()])
  .transform((val) => val === "true" || val === true);

export const illustrationCreateSchema = z.object({
  songId: z.string(),
  imageModel: z.string(),
  setAsActive: booleanFormField,
  promptId: z.string().optional(),
  promptText: z.string().optional(),
  summaryModel: z.string().optional(),
  summaryPromptVersion: z.string().optional(),
  imageFile: z.any().optional(),
});

export const illustrationGenerateSchema = z.object({
  songId: z.string(),
  versionId: z.string().min(1).optional(),
  setAsActive: booleanFormField,
  imageModel: z.enum(IMAGE_MODELS_API),
  // Allow historical settings to identify saved prompts. The generator
  // validates both fields before it creates a new prompt.
  promptVersion: z.string().min(1),
  summaryModel: z.string().min(1),
});

export const illustrationDefaultsSchema = z.object({
  summaryModel: z.enum(SUMMARY_MODELS_API),
  imageModel: z.enum(IMAGE_MODELS_API),
});

export const illustrationGenerateRequestSchema = illustrationGenerateSchema
  .partial({ imageModel: true, summaryModel: true })
  .extend({
    promptVersion: z.string().min(1).default(SUMMARY_PROMPT_VERSIONS[0]),
  });

export const illustrationModifySchema = z.object({
  imageModel: z.string().optional(),
  setAsActive: booleanFormField.optional(),
  imageFile: z.any().optional(),
});

export const illustrationPromptCreateSchema = createInsertSchema(
  illustrationPrompt,
).omit({ id: true });

export const promptModifySchema = z.object({
  text: z.string().min(1, "Prompt text cannot be empty"),
});

export const promptGenerateSchema = z.object({
  songId: z.string(),
  summaryModel: z.enum(SUMMARY_MODELS_API),
  summaryPromptVersion: z.enum(SUMMARY_PROMPT_VERSIONS),
});

export type IllustrationCreateSchema = z.infer<typeof illustrationCreateSchema>;
export type IllustrationGenerateSchema = z.infer<
  typeof illustrationGenerateSchema
>;
export type IllustrationGenerateInput = z.input<
  typeof illustrationGenerateRequestSchema
>;
export type IllustrationModifySchema = z.infer<typeof illustrationModifySchema>;
export type IllustrationPromptCreateSchema = z.infer<
  typeof illustrationPromptCreateSchema
>;
export type PromptModifySchema = z.infer<typeof promptModifySchema>;
export type PromptGenerateSchema = z.infer<typeof promptGenerateSchema>;
