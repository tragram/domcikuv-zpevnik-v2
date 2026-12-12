import {
  autofillSettingsSchema,
  DEFAULT_AUTOFILL_MODEL,
  type AutofillSettings,
} from "src/lib/contracts/autofill";
import { successJSend, zValidatorJSend } from "../responses";
import { buildApp } from "../utils";

const autofillSettingsKey = "autofill-settings";

export async function getAutofillSettings(
  kv: KVNamespace,
): Promise<AutofillSettings> {
  const stored = await kv.get(autofillSettingsKey, "json");
  const parsed = autofillSettingsSchema.safeParse(stored);
  return { model: parsed.success ? parsed.data.model : DEFAULT_AUTOFILL_MODEL };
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
