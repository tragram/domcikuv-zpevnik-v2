import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { useState, useEffect } from "react";
import { useIsOnline } from "~/hooks/use-is-online";
import { FeedStatus } from "../hooks/useSessionSync";

interface FeedStatusBarProps {
  feedStatus?: FeedStatus;
}

export const FeedStatusBar = ({ feedStatus }: FeedStatusBarProps) => {
  const { t } = useLingui();
  const isOnline = useIsOnline();

  // Debounce the connected count so transient dips (a follower reloading, which
  // briefly drops then re-adds it) don't flicker the number on screen.
  // When rawCount is undefined (no server message yet), bypass the debounce.
  const rawCount = feedStatus?.connectedClients;
  const [debouncedCount, setDebouncedCount] = useState<number | undefined>(
    rawCount,
  );
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedCount(rawCount), 500);
    return () => clearTimeout(timer);
  }, [rawCount]);
  const count = rawCount === undefined ? undefined : debouncedCount;

  if (!feedStatus?.enabled) return null;

  let statusMessage: React.ReactNode = "";
  const connected = count !== undefined && (
    <span className="hidden sm:inline">
      {" · "}<Plural value={count} one="# connected" other="# connected" />
    </span>
  );

  if (!isOnline) {
    statusMessage = t`Offline. Reconnect to internet to sync.`;
  } else if (feedStatus.relay?.loopDetected) {
    // ── Relay master: loop detected in the chain (master-facing only) ─────
    const stuck = feedStatus.relay.loopSize ?? 0;
    statusMessage = (
      <Plural
        value={stuck}
        one="⚠ Relay loop detected — # session stuck. Pick a different song to break it. ⚠"
        other="⚠ Relay loop detected — # sessions stuck. Pick a different song to break it. ⚠"
      />
    );
  } else if (feedStatus.relay?.active) {
    // ── Relay master: actively relaying upstream content ──────────────────
    const originator = feedStatus.relay.originatorNickname;
    statusMessage = (
      <>
        {originator ? <Trans>Relaying {originator}'s session</Trans> : <Trans>Relaying someone's session</Trans>}
        {connected}
      </>
    );
  } else if (feedStatus.isMaster) {
    // ── Standalone master broadcasting their own session ──────────────────
    switch (feedStatus.connectionStatus) {
      case "connecting":
        statusMessage = t`Starting session broadcast...`;
        break;
      case "reconnecting": {
        const attempt = feedStatus.retryAttempt;
        statusMessage = t`Reconnecting... (Attempt ${attempt})`;
        break;
      }
      case "connected":
        statusMessage = <><Trans>Sharing session</Trans>{connected}</>;
        break;
      default:
        statusMessage = t`Disconnected from feed server.`;
    }
  } else {
    // ── Follower ──────────────────────────────────────────────────────────
    switch (feedStatus.connectionStatus) {
      case "connecting":
        statusMessage = t`Connecting to feed...`;
        break;
      case "reconnecting":
        statusMessage = t`Lost connection to feed, reconnecting...`;
        break;
      case "connected": {
        const state = feedStatus.sessionState;
        const masterName = state?.masterNickname;
        const isActivelyConnected =
          state?.isMasterConnected ?? !!state?.masterNickname;

        if (!isActivelyConnected) {
          // We keep showing the last (stale) song, so frame it as "stopped"
          // rather than "looking" once a song has been seen.
          if (state?.songId) {
            statusMessage = masterName
              ? t`${masterName} has stopped sharing.`
              : t`The host has stopped sharing.`;
          } else {
            statusMessage = masterName
              ? t`${masterName} is looking for a song to play...`
              : t`The host is looking for a song to play...`;
          }
        } else {
          // Note when the content arrives through a relay chain.
          const chainLength = state?.chainPath?.length ?? 0;
          const originator = state?.originatorNickname;
          const host = masterName ?? t`the host`;
          statusMessage =
            chainLength > 1 && originator && originator !== masterName
              ? (
                  <Trans>
                    Following {host}'s relay<span className="hidden xs:inline"> · originated by {originator}</span>
                  </Trans>
                )
              : t`Following ${host}'s feed`;
        }
        break;
      }
      default:
        statusMessage = t`Disconnected from feed server.`;
    }
  }

  return (
    <div
      role="status"
      className={`
        fixed bottom-0 left-0 right-0 h-fit w-full
        py-2 px-4
        flex justify-center items-center
        text-center text-(--chord) text-xs
        bg-glass/75 dark:bg-glass/50
        backdrop-blur-md
        border-t-2 border-primary/60
        z-50
      `}
    >
      <span>{statusMessage}</span>
    </div>
  );
};
