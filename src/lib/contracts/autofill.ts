// Shared client/server contract: the AI features of the editor, "Autofill
// Missing Chords" and, for admins, "Tidy Up with AI".
import { z } from "zod";

export const AUTOFILL_MODELS_API = [
  "gpt-6.1-terra",
  "gpt-5.6-terra",
  "gemini-helium",
  "gemini-4-neon",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
] as const;
export type AutofillModel = (typeof AUTOFILL_MODELS_API)[number];
export const DEFAULT_AUTOFILL_MODEL: AutofillModel = "gemini-helium";

export const autofillProvider = (model: string): "google" | "openai" =>
  model.startsWith("gemini-") ? "google" : "openai";

/** Only models that were tried on real sheets; others lost lines or chords. */
export const SHEET_REVIEW_MODELS_API = ["gemini-4-neon", "gemini-3.6-flash"] as const;
export type SheetReviewModel = (typeof SHEET_REVIEW_MODELS_API)[number];
export const DEFAULT_SHEET_REVIEW_MODEL: SheetReviewModel = "gemini-4-neon";

export const sheetReviewSchema = z.object({
  chordpro: z.string().trim().min(1),
  notes: z.array(z.object({ quote: z.string(), message: z.string() })),
});
export type SheetReview = z.infer<typeof sheetReviewSchema>;

export const autofillSettingsSchema = z.object({
  model: z.enum(AUTOFILL_MODELS_API),
  reviewModel: z.enum(SHEET_REVIEW_MODELS_API),
});
export type AutofillSettings = z.infer<typeof autofillSettingsSchema>;
