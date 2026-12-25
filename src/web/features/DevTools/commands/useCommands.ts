import { useCallback, useEffect, useState } from "react";
import { findCommand, type CommandOptions, type CommandsState } from "src/lib/contracts/dev-commands";
import { devRequest, errorText } from "../api";

const POLL_MS = 1000;

/** The command runner's state, refreshed every second while something runs. */
export function useCommands() {
  const [state, setState] = useState<CommandsState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const call = useCallback(async (path: string, body?: unknown) => {
    try {
      setState(await devRequest<CommandsState>(path, body));
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  const refresh = useCallback(() => call("/commands"), [call]);
  const run = useCallback((id: string, options: CommandOptions) => call("/commands/run", { id, options }), [call]);
  const stop = useCallback(() => call("/commands/stop", {}), [call]);

  const running = state?.running ?? null;
  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const timer = running ? setInterval(refresh, POLL_MS) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [running, refresh]);

  /** When a command last changed what the song review shows. */
  const reviewChangedAt = Math.max(
    0,
    ...Object.values(state?.runs ?? {}).map((r) => (findCommand(r.id)?.refreshesReview ? r.finishedAt ?? 0 : 0)),
  );
  return { state, error, refresh, run, stop, reviewChangedAt };
}

export type Commands = ReturnType<typeof useCommands>;
