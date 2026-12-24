import { HTTPException } from "hono/http-exception";

const field = (source: unknown, key: string): unknown =>
  typeof source === "object" && source !== null
    ? (source as Record<string, unknown>)[key]
    : undefined;

/**
 * Runs one request to an AI provider and turns its failure into an error that
 * is safe to show. Provider messages can repeat the prompt or part of the API
 * key, so users only get the provider's name and the error code or status.
 */
export async function aiRequest<T>(
  provider: string,
  request: () => Promise<T>,
): Promise<T> {
  try {
    return await request();
  } catch (error) {
    // OpenAI and Google set `status`; Hugging Face keeps the whole response.
    const status = field(error, "status") ?? field(field(error, "httpResponse"), "status");
    const code = field(error, "code");
    console.error({
      event: "ai_request_failed",
      provider,
      status,
      code,
      message: (error instanceof Error ? error.message : String(error))
        .replace(/\b(?:sk-|hf_|AIza)[\w*-]+/g, "[redacted API key]")
        .slice(0, 2000),
    });
    const reason = code ?? status;
    throw new HTTPException(502, {
      message: `${provider} could not complete the request${reason ? ` (${String(reason)})` : ""}`,
    });
  }
}
