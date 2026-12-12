import { t } from "@lingui/core/macro";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { toast } from "sonner";
import type { SessionSyncState, SessionSyncWSMessage, UpdateSongMessage } from "src/lib/contracts/session-sync";

/**
 * Stable identifier for this browser tab, shared by every useSessionSync
 * instance in the tab. The DO uses it to deduplicate the follower count: if a
 * tab opens more than one connection to the same session (for example a relay
 * page whose relay hook AND its rendered SongView both connect upstream), the
 * tab is still counted as a single follower.
 *
 * Persisted in sessionStorage so it survives a page reload: a reload's new
 * socket reuses the id, collapsing with the old (not-yet-closed) socket on the
 * DO instead of counting as a second follower. sessionStorage is per-tab and
 * cleared when the tab closes, so distinct tabs still get distinct ids.
 */
function resolveTabClientId(): string {
  const fresh = () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `cid-${Math.random().toString(36).slice(2)}-${Date.now()}`;
  try {
    if (typeof sessionStorage === "undefined") return fresh();
    const existing = sessionStorage.getItem("sessionSyncTabId");
    if (existing) return existing;
    const id = fresh();
    sessionStorage.setItem("sessionSyncTabId", id);
    return id;
  } catch {
    return fresh();
  }
}

const TAB_CLIENT_ID = resolveTabClientId();

/** Stable empty audience so consumers' effect deps don't churn while the
 *  first count is still unknown. */
const NO_CLIENTS: string[] = [];

/** How long a visibility-probe ping may go unanswered before the socket is
 *  declared dead and closed (which triggers an immediate reconnect). */
const VISIBILITY_PROBE_TIMEOUT_MS = 5_000;

export type ConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected";

/** State exposed by useMasterRelay when a relay is active. */
export type RelayStatus = {
  /** Whether the relay is actively bridging upstream content downstream. */
  active: boolean;
  /** Whether a cycle was detected in the relay chain. */
  loopDetected: boolean;
  /** The full chain path at the time of detection / current relay. */
  chainPath: string[];
  /** Nickname of the chain originator. */
  originatorNickname: string | null;
  /** Number of unique masters in the loop (set only when loopDetected). */
  loopSize?: number;
};

export type FeedStatus = {
  isMaster: boolean;
  enabled: boolean;
  isConnected: boolean;
  connectedClients: number | undefined;
  connectionStatus: ConnectionStatus;
  retryAttempt: number;
  sessionState?: SessionSyncState;
  /** Set when a loop-detected message is received from the upstream DO. */
  loopInfo?: { detected: boolean; chainPath: string[]; loopSize: number };
  /** Populated by useMasterRelay when the relay feature is in use. */
  relay?: RelayStatus;
};

export interface UseSessionSyncOptions {
  masterNickname: string | undefined;
  isMaster: boolean;
  enabled?: boolean;
  initialState?: SessionSyncState;
  onKicked?: () => void;
}

export function useSessionSync({
  masterNickname,
  isMaster,
  enabled = true,
  initialState,
  onKicked,
}: UseSessionSyncOptions) {
  // Sanity check only — logged from an effect so render stays side-effect free.
  useEffect(() => {
    if (
      initialState?.masterNickname &&
      initialState.masterNickname !== masterNickname
    ) {
      console.warn(
        `Session sync received initialState.nickname ${initialState.masterNickname} but masterNickname ${masterNickname}`,
      );
    }
  }, [initialState, masterNickname]);

  const [sessionState, setSessionState] = useState<SessionSyncState | null>(
    initialState ?? null,
  );
  // Distinct client ids in this session's audience (master role), as reported
  // by the DO; null until the first count arrives. The displayed count is just
  // this array's length. Forwarded upstream by a relay so its subtree is
  // counted by identity, not summed.
  const [audienceClients, setAudienceClients] = useState<string[] | null>(
    null,
  );
  const [isConnected, setIsConnected] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("connecting");
  const [loopInfo, setLoopInfo] = useState<
    { detected: boolean; chainPath: string[]; loopSize: number } | undefined
  >(undefined);

  const socketRef = useRef<WebSocket | null>(null);
  const pendingUpdateRef = useRef<UpdateSongMessage | null>(null);
  // Loop notifications queued while the socket is still connecting — loop
  // detection often fires right after navigation, before the WS is open.
  const pendingLoopRef = useRef<string[] | null>(null);
  // Last relay-subtree (audience client ids) reported upstream (follower role).
  // Kept in a ref so it can be re-sent after a reconnect — a fresh socket has a
  // fresh attachment on the upstream DO, which would otherwise forget it. The
  // companion key is the order-insensitive signature used to skip no-op resends.
  const relaySubtreeRef = useRef<string[] | null>(null);
  const relaySubtreeKeyRef = useRef<string | null>(null);
  // Content key of the last sync, used to clear loopInfo only when the
  // broadcast content genuinely changed (loop resolved), not on mere
  // connection-state toggles.
  const lastSyncKeyRef = useRef<string | null>(null);
  const pingIntervalRef = useRef<number | undefined>(undefined);
  const reconnectTimeoutRef = useRef<number | undefined>(undefined);
  const missedPongsRef = useRef(0);
  // Source of truth for the reconnect backoff. Mirrored into retryAttempt state
  // for display; kept in a ref so onclose can schedule the retry timer as a
  // plain statement instead of inside a setState updater (updaters must be
  // pure — React may invoke them more than once).
  const retryAttemptRef = useRef(0);
  // Set when the server displaces us as master — suppresses reconnect in onclose.
  const kickedRef = useRef(false);
  const onKickedRef = useRef(onKicked);
  useEffect(() => {
    onKickedRef.current = onKicked;
  }, [onKicked]);

  const resetRetryAttempt = useCallback(() => {
    retryAttemptRef.current = 0;
    setRetryAttempt(0);
  }, []);

  const cleanupSockets = useCallback(() => {
    if (socketRef.current) {
      const ws = socketRef.current;
      ws.onclose = null; // Prevent reconnect loop during teardown
      // Explicit departure over the still-open socket: delivered reliably even
      // when the close frame / webSocketClose is delayed, so the DO drops us
      // from the audience immediately (e.g. when this tab navigates away).
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: "leave" }));
        } catch {
          /* socket already gone */
        }
      }
      ws.close();
      socketRef.current = null;
    }
    clearTimeout(reconnectTimeoutRef.current);
    clearInterval(pingIntervalRef.current);
  }, []);

  const connect = useCallback(() => {
    function attemptConnection() {
      cleanupSockets();
      if (!enabled || !masterNickname) return;

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const url = new URL(
        `${protocol}//${window.location.host}/api/session/${encodeURIComponent(
          masterNickname,
        )}`,
      );
      url.searchParams.set("role", isMaster ? "master" : "follower");
      // Stable per-tab id so the DO can collapse duplicate connections from
      // this tab to the same session into a single counted client.
      url.searchParams.set("cid", TAB_CLIENT_ID);

      const ws = new WebSocket(url.toString());
      socketRef.current = ws;

      ws.onopen = () => {
        setIsConnected(true);
        setConnectionStatus("connected");
        resetRetryAttempt();
        missedPongsRef.current = 0;

        // Flush any pending update (master only)
        if (isMaster && pendingUpdateRef.current) {
          ws.send(JSON.stringify(pendingUpdateRef.current));
          pendingUpdateRef.current = null;
        }

        // Flush a queued loop notification (master only) — without this the
        // cascade dies whenever the loop is detected before the WS is open.
        if (isMaster && pendingLoopRef.current) {
          ws.send(
            JSON.stringify({
              type: "loop-detected",
              chainPath: pendingLoopRef.current,
            }),
          );
          pendingLoopRef.current = null;
        }

        // Re-report our subtree after (re)connect (follower only) — the upstream
        // DO tracks it on the socket attachment, which is fresh now.
        if (!isMaster && relaySubtreeRef.current !== null) {
          ws.send(
            JSON.stringify({
              type: "relay-subtree",
              clients: relaySubtreeRef.current,
            }),
          );
        }

        // Heartbeat: ping every 90s, close if pong is missed
        pingIntervalRef.current = window.setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (missedPongsRef.current >= 1) {
            ws.close();
            return;
          }
          ws.send(JSON.stringify({ type: "ping" }));
          missedPongsRef.current++;
        }, 90_000);
      };

      ws.onmessage = (event) => {
        missedPongsRef.current = 0; // Reset heartbeat on ANY message
        const data: SessionSyncWSMessage = JSON.parse(event.data);

        if (data.type === "client-count") {
          setAudienceClients(data.clients ?? []);
        } else if (data.type === "sync" && !isMaster) {
          if (data.versionRevision === undefined || (data.songId !== null && (
            !data.versionId || typeof data.versionRevision !== "number" ||
            !Number.isSafeInteger(data.versionRevision) || data.versionRevision <= 0
          ))) return;
          // Ignore a null song: keep showing the last one (better stale than
          // blank). A master sends null to leave the discovery list or when
          // stopping; the song and its chain context are preserved either way.
          const ignoreNull = data.songId === null;
          setSessionState((prev) => ({
            songId: ignoreNull ? (prev?.songId ?? null) : data.songId,
            versionId: ignoreNull ? (prev?.versionId ?? null) : data.versionId,
            versionRevision: ignoreNull ? (prev?.versionRevision ?? null) : data.versionRevision,
            transposeSteps: ignoreNull
              ? (prev?.transposeSteps ?? null)
              : data.transposeSteps,
            masterAvatar: data.masterAvatar,
            masterNickname: data.masterNickname,
            masterId: data.masterId,
            isMasterConnected: data.isMasterConnected,
            chainPath: ignoreNull
              ? (prev?.chainPath ?? [])
              : (data.chainPath ?? []),
            originatorNickname: ignoreNull
              ? (prev?.originatorNickname ?? null)
              : (data.originatorNickname ?? null),
          }));
          // New broadcast *content* (song or chain changed) means the chain
          // restructured — any previously reported loop is resolved. Syncs that
          // only toggle connection state (or carry null) must NOT clear it.
          if (!ignoreNull) {
            const syncKey = JSON.stringify([
              data.songId,
              data.versionId,
              data.chainPath ?? [],
            ]);
            if (
              lastSyncKeyRef.current !== null &&
              lastSyncKeyRef.current !== syncKey
            ) {
              setLoopInfo(undefined);
            }
            lastSyncKeyRef.current = syncKey;
          }
        } else if (data.type === "master-replaced") {
          kickedRef.current = true;
          onKickedRef.current?.();
        } else if (data.type === "loop-detected") {
          setLoopInfo({
            detected: true,
            chainPath: data.chainPath,
            loopSize: data.loopSize,
          });
        }
      };

      ws.onclose = (event) => {
        setIsConnected(false);
        clearInterval(pingIntervalRef.current);

        if (event.reason === "New master connected" || kickedRef.current) {
          // The master-replaced message usually arrives (and fires onKicked)
          // before this close does — only fire for a close-only displacement.
          if (!kickedRef.current) {
            kickedRef.current = true;
            onKickedRef.current?.();
          }
          return;
        }

        setConnectionStatus("reconnecting");
        const attempt = retryAttemptRef.current;
        retryAttemptRef.current = attempt + 1;
        setRetryAttempt(attempt + 1);
        const delay = Math.min(1000 * Math.pow(2, attempt), 30000);
        const jitterDelay = delay + delay * 0.25 * (Math.random() * 2 - 1);
        reconnectTimeoutRef.current = window.setTimeout(
          attemptConnection,
          jitterDelay,
        );
      };

      ws.onerror = () => ws.close();
    }

    attemptConnection();
  }, [enabled, masterNickname, isMaster, cleanupSockets, resetRetryAttempt]);

  // Main mount / reconnect effect
  useEffect(() => {
    connect();
    return () => {
      cleanupSockets();
    };
  }, [connect, cleanupSockets]);

  // Online / offline detection
  useEffect(() => {
    if (!enabled || !masterNickname) return;

    const handleOnline = () => {
      if (kickedRef.current) return; // a displaced master must stay displaced
      toast.info(
        isMaster
          ? t`Reconnected: attempting to broadcast`
          : t`Reconnected: attempting to reload the feed`,
      );
      resetRetryAttempt();
      setConnectionStatus("connecting");
      connect();
    };

    const handleOffline = () => {
      setIsConnected(false);
      setConnectionStatus("disconnected");
      toast.warning(t`Connection to feed lost`);
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [enabled, masterNickname, isMaster, connect, resetRetryAttempt]);

  // Revalidate the connection whenever the tab becomes visible/focused again.
  // While a tab is hidden the browser throttles or freezes its timers, so a
  // socket that died in the background never runs its reconnect backoff — the
  // session (and especially a relay) stays dead until the user returns. On
  // return: reconnect a closed socket immediately, and probe an "open" one,
  // which may be half-dead after a background freeze without a close event.
  useEffect(() => {
    if (!enabled || !masterNickname) return;

    const revalidate = () => {
      if (document.visibilityState !== "visible") return;
      if (kickedRef.current) return; // a displaced master must stay displaced
      const ws = socketRef.current;
      if (ws?.readyState === WebSocket.CONNECTING) return; // attempt in flight
      if (ws?.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: "ping" }));
          missedPongsRef.current++;
          // Any server message resets missedPongs; silence means a dead socket.
          window.setTimeout(() => {
            if (socketRef.current === ws && missedPongsRef.current > 0) {
              ws.close(); // onclose schedules the reconnect
            }
          }, VISIBILITY_PROBE_TIMEOUT_MS);
        } catch {
          ws.close();
        }
        return;
      }
      // Closed (or never created): any scheduled retry was throttled away —
      // reconnect right now with fresh backoff.
      resetRetryAttempt();
      setConnectionStatus("connecting");
      connect();
    };

    document.addEventListener("visibilitychange", revalidate);
    window.addEventListener("focus", revalidate);
    window.addEventListener("pageshow", revalidate);
    return () => {
      document.removeEventListener("visibilitychange", revalidate);
      window.removeEventListener("focus", revalidate);
      window.removeEventListener("pageshow", revalidate);
    };
  }, [enabled, masterNickname, connect, resetRetryAttempt]);

  /**
   * Send an update-song message to the Durable Object.
   *
   * Options carry the displayed revision and, for relays, the upstream chain.
   * isRelay skips the D1 discovery write for relayed content.
   */
  const updateSong = useCallback(
    (
      songId: string,
      transposeSteps: number,
      versionId: string,
      options: Pick<UpdateSongMessage, "versionRevision" | "chainPath" | "originatorNickname" | "isRelay">,
    ) => {
      if (!isMaster) return;

      // Revision is required; relay metadata remains optional.
      const payload: UpdateSongMessage = {
        type: "update-song",
        songId,
        transposeSteps,
        versionId,
        ...options,
      };

      const ws = socketRef.current;
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
        pendingUpdateRef.current = null;
      } else {
        pendingUpdateRef.current = payload;

        if (
          !ws ||
          ws.readyState === WebSocket.CLOSED ||
          ws.readyState === WebSocket.CLOSING
        ) {
          resetRetryAttempt();
          setConnectionStatus("connecting");
          connect();
        }
      }
    },
    [isMaster, connect, resetRetryAttempt],
  );

  /**
   * Send a loop-detected notification to the Durable Object.
   * The DO will broadcast it to all connected clients so the signal cascades
   * through the relay chain. Queued and flushed on open if not yet connected.
   */
  const notifyLoopDetected = useCallback((chainPath: string[]) => {
    const ws = socketRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "loop-detected", chainPath }));
    } else {
      pendingLoopRef.current = chainPath;
    }
  }, []);

  /**
   * Report this client's audience (the distinct client ids watching through it)
   * to the session it follows (follower role only). Used by relaying followers
   * so the upstream session counts the whole subtree behind them by identity.
   * Deduped (order-insensitive) and re-sent automatically after reconnects.
   */
  const reportRelaySubtree = useCallback((clients: string[]) => {
    const key = [...clients].sort().join(",");
    if (relaySubtreeKeyRef.current === key) return;
    relaySubtreeKeyRef.current = key;
    relaySubtreeRef.current = clients;
    const ws = socketRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "relay-subtree", clients }));
    }
    // If not open: onopen re-reports from relaySubtreeRef.
  }, []);

  const feedStatus = useMemo<FeedStatus>(
    () => ({
      isMaster,
      enabled,
      isConnected,
      connectedClients: audienceClients?.length,
      connectionStatus,
      retryAttempt,
      sessionState: sessionState ?? undefined,
      loopInfo,
    }),
    [
      isMaster,
      enabled,
      isConnected,
      audienceClients,
      connectionStatus,
      retryAttempt,
      sessionState,
      loopInfo,
    ],
  );

  return {
    feedStatus,
    updateSong,
    notifyLoopDetected,
    reportRelaySubtree,
    /** Audience client ids (master role) — forwarded upstream by a relay. */
    audienceClients: audienceClients ?? NO_CLIENTS,
  };
}
