import {
  autofillSettingsSchema,
  DEFAULT_AUTOFILL_MODEL,
  DEFAULT_SHEET_REVIEW_MODEL,
  type AutofillSettings,
} from "src/lib/contracts/autofill";
import { successJSend, zValidatorJSend } from "../responses";
import { buildApp } from "../utils";

const autofillSettingsKey = "autofill-settings";

export async function getAutofillSettings(
  kv: KVNamespace,
): Promise<AutofillSettings> {
  const stored = await kv.get<Partial<AutofillSettings>>(autofillSettingsKey, "json");
  // Each on its own: settings saved by older versions have only the first one.
  const { model, reviewModel } = autofillSettingsSchema.shape;
  return {
    model: model.catch(DEFAULT_AUTOFILL_MODEL).parse(stored?.model),
    reviewModel: reviewModel.catch(DEFAULT_SHEET_REVIEW_MODEL).parse(stored?.reviewModel),
  };
}

export const autofillSettingsRoutes = buildApp()
  .get("/", async (c) =>
    successJSend(c, await getAutofillSettings(c.env.KV)),
  )
  .put("/", zValidatorJSend("json", autofillSettingsSchema), async (c) => {
    const settings = c.req.valid("json");
    await c.env.KV.put(autofillSettingsKey, JSON.stringify(settings));
    return successJSend(c, settings);
  });
