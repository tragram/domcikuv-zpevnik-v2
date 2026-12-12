// Shared client/server contract: model used for the editor's
// "Autofill Missing Chords" feature.
import { z } from "zod";

export const AUTOFILL_MODELS_API = [
  "gpt-6.1-terra",
  "gpt-5.6-terra",
  "gemini-4-neon",
  "gemini-4-hydrogen",
  "gemini-4-argon",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-pro",
] as const;
export type AutofillModel = (typeof AUTOFILL_MODELS_API)[number];
export const DEFAULT_AUTOFILL_MODEL: AutofillModel = "gemini-3.5-flash";

export const autofillProvider = (model: string): "google" | "openai" =>
  model.startsWith("gemini-") ? "google" : "openai";

export const autofillSettingsSchema = z.object({
  model: z.enum(AUTOFILL_MODELS_API),
});
export type AutofillSettings = z.infer<typeof autofillSettingsSchema>;
