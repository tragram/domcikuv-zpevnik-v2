import { t } from "@lingui/core/macro";
import { ApiException } from "src/lib/contracts/jsend";

// What Chrome, Safari and Firefox say when a request never got an answer.
const NETWORK_FAILURE = /^(Failed to fetch|Load failed|NetworkError\b)/;

/** For requests someone waits for: on a weak signal, show the saved copy instead. */
export const quickRequest = () => ({ init: { signal: AbortSignal.timeout(10_000) } });

/** True when the request got no answer at all, so the server decided nothing. */
export const isConnectionError = (error: unknown): boolean =>
  !(error instanceof ApiException) &&
  error instanceof Error &&
  (NETWORK_FAILURE.test(error.message) || error.name === "TimeoutError");

/** Text to show for a failed request: the server's own message if there is one. */
export function errorMessage(error: unknown, fallback?: string): string {
  if (isConnectionError(error))
    return t`Couldn’t connect. Check your internet connection and try again.`;
  // Better Auth returns plain objects instead of throwing errors.
  const message = (error as { message?: unknown } | null | undefined)?.message;
  return (typeof message === "string" && message) || fallback || t`Something went wrong. Please try again.`;
}
