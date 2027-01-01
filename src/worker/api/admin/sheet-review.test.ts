import { beforeEach, expect, it, vi } from "vitest";
import { getAutofillSettings } from "./autofill";
import { sheetReviewRoutes } from "./sheet-review";

const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));
vi.mock("@google/genai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@google/genai")>()),
  GoogleGenAI: class { models = { generateContent }; },
}));

const kv = (stored: unknown) => ({ get: async () => stored }) as unknown as KVNamespace;
const review = (env: object = {}) =>
  sheetReviewRoutes.request("/", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chordpro: "[C]La" }),
  }, { GOOGLE_API_KEY: "key", KV: kv(null), ...env });

beforeEach(() => vi.clearAllMocks());

it("sends the sheet with its long lines and returns the result with notes", async () => {
  const result = { chordpro: "[C]La la", notes: [{ quote: "La", message: "Zkontroluj" }] };
  generateContent.mockResolvedValue({ text: JSON.stringify(result) });
  const response = await review();
  expect(await response.json()).toMatchObject({ status: "success", data: result });
  expect(generateContent).toHaveBeenCalledWith(expect.objectContaining({ model: "gemini-4-neon", contents: "[C]La\n\n--- LINES OVER 48 CHARACTERS ---\nnone" }));
});

it.each([undefined, "not JSON", "{}", '{"chordpro":" ","notes":[]}'])("refuses an unusable answer: %s", async (text) => {
  generateContent.mockResolvedValue({ text });
  expect((await review()).status).toBe(502);
});

it("doesn't call the AI without a key", async () => {
  expect((await review({ GOOGLE_API_KEY: "" })).status).toBe(500);
  expect(generateContent).not.toHaveBeenCalled();
});

it("keeps the autofill model saved before there was a model for sheets", async () => {
  expect(await getAutofillSettings(kv({ model: "gemini-4-neon" }))).toEqual({ model: "gemini-4-neon", reviewModel: "gemini-4-neon" });
});

it.each([null, { model: "gemini-3.5-flash" }, { model: "gemini-4-argon" }])("uses the default models instead of %j", async (stored) => {
  expect(await getAutofillSettings(kv(stored))).toEqual({ model: "gemini-helium", reviewModel: "gemini-4-neon" });
});
