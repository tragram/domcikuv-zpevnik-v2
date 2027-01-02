// Shared client/server contract: the response shapes of the worker's API.
// Request schemas live next to this file (editor-schema, illustration-schema,
// admin-songs, users, session-sync).
import type {
  IllustrationPromptDB,
  SongDataDB,
  SongIllustrationDB,
  SongImportDB,
  SongSubmissionDB,
  SongVersionDB as SongVersionRowDB,
  SongVersionWithSubmission as SongVersionDB,
} from "src/lib/db/schema";

export type {
  IllustrationCreateSchema,
  IllustrationGenerateInput,
  IllustrationGenerateSchema,
  IllustrationModifySchema,
  IllustrationPromptCreateSchema,
  PromptGenerateSchema,
  PromptModifySchema,
} from "./illustration-schema";

/** A song row with its current version (plus import/submission) and illustration. */
export type PopulatedSongDB = SongDataDB & {
  currentVersion:
    | (SongVersionRowDB & {
        songImport: SongImportDB | null;
        submission: SongSubmissionDB | null;
      })
    | null;
  currentIllustration: SongIllustrationDB | null;
};

export type SourceAttributionApi = {
  sourceId: SongImportDB["sourceId"];
  originalContent: string;
  url: string;
};

export type CurrentIllustrationApi = {
  illustrationId: string;
  imageModel: string;
  imageURL: string;
  thumbnailURL: string;
  promptId: string;
  promptURL: string;
};

export type SongbookDataApi = {
  user: string;
  image: string;
  name: string;
  /** Owner's unique nickname, when set. Used as the shareable URL slug. */
  nickname: string | null;
  songIds: string[];
};

// A user's per-song songbook entry: membership + their personal pin / key / capo.
// `keyIndex` is the absolute sounding key as a pitch class (0..11), or null.
export type SongbookEntryApi = {
  songId: string;
  pinnedVersionId: string | null;
  keyIndex: number | null;
  capo: number | null;
  // The resolved displayable song, attached by both songbook endpoints ONLY for
  // a non-canonical pin — a pinned draft that isn't in the global list (a pending
  // edit, or a foreign draft someone pinned). Canonical entries omit it (resolved
  // client-side from the global list) so the payload stays small. Lets a viewer
  // render another user's songbook — including pending songs — without polluting
  // the shared SongDB.
  song?: SongDataApi;
};

export type SongDataApi = {
  id: string;
  versionId?: string;
  versionStatus?: SongVersionDB["status"];
  versionRevision?: number;
  versionNumber?: number;
  /** Publicly selectable published versions; excludes history and pending submissions. */
  publishedVersionIds?: string[];
  versionLabel?: string | null;
  versionDescription?: string | null;
  versionAuthorId?: string;
  versionParentId?: string | null;
  versionParentIsImported?: boolean;
  versionCreatedAt?: Date | string;
  versionUpdatedAt?: Date | string;
  isOfficial?: boolean;
  submissionIntent?: SongVersionDB["submissionIntent"];
  baseRevision?: number | null;
  archivePreviousOnPublish?: boolean;
  makeOfficialOnPublish?: boolean;
  title: string;
  artist: string;
  tags?: string;
  featuredIn?: string;
  originalSong?: string;
  key?: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  startMelody?: string;
  language?: string;
  tempo?: number;
  timeSignature?: string;
  capo?: number;
  range?: string;
  youtubeId?: string;
  chordpro: string;
  /** Source attribution. Keep this response key for existing clients and offline data. */
  externalSource: SourceAttributionApi | null;
  /** Original text retained for the editor when the sheet has been revised. */
  importOriginalContent?: string;
  currentIllustration?: CurrentIllustrationApi;
  updateStatus?: "added" | "modified" | "deleted";
  // Hidden from the browse list but still reachable via search / direct link.
  officialVersionId?: string | null;
  // Attribution only; isOfficial determines the shown version's role.
  versionAuthor?: { id: string; name: string };
};

export type SongDataAdminApi = SongDataDB &
  SongVersionDB & { externalSource: SourceAttributionApi | null };

// A song version enriched with its import source (if it was imported), used by
// the admin songs table to detect/badge external songs without an extra query.
export type SongVersionAdminApi = SongVersionDB & {
  // First author (credited everywhere); see saveSongVersion for the import exception.
  authorName: string;
  // Author of the latest revision snapshot, including lifecycle changes such as approval.
  lastEditorName: string | null;
  versionNumber?: number;
  isOfficial?: boolean;
  importSourceId: SongImportDB["sourceId"] | null;
  importUrl: string | null;
};

export type SongVersionSummaryApi = Pick<
  SongVersionDB,
  "id" | "status" | "key" | "capo"
> & {
  label?: string | null;
  description?: string | null;
  revision?: number;
  versionNumber?: number;
  updatedAt?: Date | string;
  importSourceId?: SongImportDB["sourceId"] | null;
  createdAt: Date | string;
  author: { id: string; name: string };
  isCurrent: boolean;
};

// API responses serialize Drizzle's `Date` columns as either a `Date`
// (same-process call) or a JSON `string` (over the wire) — everything else
// passes through from the DB row as-is, so a new/renamed DB column shows up
// here automatically instead of needing a manually kept-in-sync field list.
export type SongVersionApi = Omit<
  SongVersionDB,
  | "parentId"
  | "importId"
  | "tags"
  | "featuredIn"
  | "originalSong"
  | "key"
  | "language"
  | "capo"
  | "range"
  | "startMelody"
  | "tempo"
  | "timeSignature"
  | "youtubeId"
  | "approvedBy"
  | "approvedAt"
  | "createdAt"
  | "updatedAt"
> & {
  isOfficial?: boolean;
  versionNumber?: number;
  importSourceId?: SongImportDB["sourceId"] | null;
  parentId?: string | null;
  importId?: string | null;
  tags?: string | null;
  featuredIn?: string | null;
  originalSong?: string | null;
  key?: string | null;
  language?: string | null;
  capo?: number | null;
  range?: string | null;
  startMelody?: string | null;
  tempo?: string | null;
  timeSignature?: string | null;
  youtubeId?: string | null;
  approvedBy?: string | null;
  approvedAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

export type SongIllustrationApi = Omit<
  SongIllustrationDB,
  "createdAt" | "updatedAt"
> & {
  createdAt: Date | string;
  updatedAt: Date | string;
};

export type IllustrationPromptApi = Omit<
  IllustrationPromptDB,
  "createdAt" | "updatedAt"
> & {
  createdAt: Date | string;
  updatedAt: Date | string;
};

export type UserApi = {
  id: string;
  name?: string | null;
  email: string;
  image?: string | null;
  role?: string;
};

export type EditorSubmissionResponse = {
  song: SongDataDB;
  version: SongVersionDB;
  status?: string;
  firstImportedSheetEdit?: boolean;
};

export type SongWithCurrentVersionDB = SongDataDB &
  SongVersionDB & { id: string };

export type AdminIllustrationResponse = {
  song: PopulatedSongDB;
  illustration: SongIllustrationDB;
  prompt: IllustrationPromptDB;
};
