import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { autofillChordproSchema } from "src/lib/contracts/editor-schema";
import { sheetReviewSchema, type SheetReviewModel } from "src/lib/contracts/autofill";
import { z } from "zod";
import { aiRequest } from "../../helpers/ai-request";
import { withLongLines, withoutLongLines } from "../../helpers/long-lines";
import { SHEET_REVIEW_INSTRUCTIONS } from "../../helpers/sheet-review-instructions";
import { failJSend, successJSend, zValidatorJSend } from "../responses";
import { buildApp } from "../utils";
import { getAutofillSettings } from "./autofill";

// Measured on 20 to 45 real sheets: with less thinking, Flash returns nonsense.
const THINKING: Record<SheetReviewModel, ThinkingLevel> = {
  "gemini-4-neon": ThinkingLevel.LOW,
  // Tried as gemini-3.5-flash, which Google now routes to this one.
  "gemini-3.6-flash": ThinkingLevel.MEDIUM,
};

const parseReview = (text: string | undefined) => {
  try {
    return sheetReviewSchema.safeParse(JSON.parse(text ?? "")).data;
  } catch {
    return undefined;
  }
};

/** Prepares a sheet for approval. Saves nothing: the admin checks the result. */
export const sheetReviewRoutes = buildApp().post(
  "/",
  zValidatorJSend("json", autofillChordproSchema),
  async (c) => {
    const apiKey = c.env.GOOGLE_API_KEY;
    if (!apiKey) {
      return failJSend(c, "The server has no API key for the selected AI model", 500, "MISSING_API_KEY");
    }
    const { reviewModel } = await getAutofillSettings(c.env.KV);
    const ai = new GoogleGenAI({ apiKey });
    const response = await aiRequest("Google", () =>
      ai.models.generateContent({
        model: reviewModel,
        contents: withLongLines(c.req.valid("json").chordpro),
        config: {
          systemInstruction: SHEET_REVIEW_INSTRUCTIONS,
          thinkingConfig: { thinkingLevel: THINKING[reviewModel] },
          responseMimeType: "application/json",
          responseJsonSchema: z.toJSONSchema(sheetReviewSchema),
        },
      }),
    );
    const review = parseReview(response.text);
    if (!review) {
      return failJSend(c, "The AI returned an unreadable response", 502, "AI_INVALID_RESPONSE");
    }
    return successJSend(c, { ...review, chordpro: withoutLongLines(review.chordpro) });
  },
);
