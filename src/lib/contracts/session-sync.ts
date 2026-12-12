// Shared client/server contract for "listen-along" sessions: the SessionSync
// Durable Object's WebSocket protocol and the /api/session REST responses.

// ─── Shared state shape (persisted + broadcast) ───────────────────────────────

export interface SessionSyncState {
  songId: string | null;
  versionId: string | null;
  versionRevision: number | null;
  transposeSteps: number | null;
  masterAvatar: string | null;
  masterNickname: string | null;
  masterId: string | null;
  isMasterConnected?: boolean;
  /** Full relay chain: [originatorId, ..., currentMasterId].
   *  Empty array means standalone (not relaying). */
  chainPath: string[];
  /** Nickname of chainPath[0]. Null when standalone. */
  originatorNickname: string | null;
}

// ─── WebSocket message types (server → client) ────────────────────────────────

export interface SyncMessage extends SessionSyncState {
  type: "sync";
  /** Sent only in the initial sync to the connecting socket. */
  isMaster?: boolean;
}

export interface PongMessage {
  type: "pong";
}

export interface MasterReplacedMessage {
  type: "master-replaced";
}

export interface ClientCountMessage {
  type: "client-count";
  connectedClients: number;
  /** The audience as distinct client ids; a relaying follower forwards this
   *  upstream so its subtree is counted by identity, not by a summed count. */
  clients: string[];
}

/** Broadcast when a relay master detects a cycle in the chain. */
export interface LoopDetectedMessage {
  type: "loop-detected";
  /** The chain that forms the loop. */
  chainPath: string[];
  /** Number of masters involved in the loop. */
  loopSize: number;
}

export type SessionSyncWSMessage =
  | SyncMessage
  | PongMessage
  | MasterReplacedMessage
  | ClientCountMessage
  | LoopDetectedMessage;

// ─── WebSocket message types (client → server) ────────────────────────────────

export interface UpdateSongMessage {
  type: "update-song";
  songId: string;
  versionId: string;
  versionRevision: number;
  transposeSteps: number;
  /** Full relay chain including the sender as last element. Omitted by a
   *  standalone originator — the DO defaults to [masterId]. */
  chainPath?: string[];
  /** Nickname of chainPath[0]. Null/omitted when standalone. */
  originatorNickname?: string | null;
  /** True for relayed content — skips the D1 write so relay content doesn't
   *  pollute the sessions list. */
  isRelay?: boolean;
}

/** Sent right before the client closes its socket (see handleLeave). */
export interface LeaveMessage {
  type: "leave";
}

/** A relaying follower reporting the distinct client ids watching through it. */
export interface RelaySubtreeMessage {
  type: "relay-subtree";
  clients: string[];
}

/** A relay master reporting a detected cycle (no loopSize — the DO derives it). */
export interface LoopDetectedReportMessage {
  type: "loop-detected";
  chainPath: string[];
}

/** Heartbeat — answered by the runtime auto-response, never reaches the DO. */
export interface PingMessage {
  type: "ping";
}

export type SessionSyncClientMessage =
  | UpdateSongMessage
  | LeaveMessage
  | RelaySubtreeMessage
  | LoopDetectedReportMessage
  | PingMessage;

// ─── REST: GET /api/session ───────────────────────────────────────────────────

export type SyncSessionData = {
  masterId: string;
  timestamp: Date;
  songId: string;
  avatar: string | undefined;
  nickname: string;
};

export type SessionsResponseData = SyncSessionData[];
