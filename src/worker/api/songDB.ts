import { eq, not } from "drizzle-orm";
import type { Context } from "hono";
import { illustrationPrompt, songIllustration } from "src/lib/db/schema";
import { z } from "zod";
import {
  getSongbooks,
  retrievePendingSongs,
  retrieveSingleSong,
  retrieveSongs,
} from "../helpers/song-helpers";
import { cachedSnapshot, SnapshotDataset } from "../helpers/snapshot-cache";
import { failJSend, successJSend, successJSendRaw, zValidatorJSend } from "./responses";
import { AppEnv, buildApp } from "./utils";
import { externalRoutes } from "./external";
import { retrieveVersionSummaries } from "../helpers/song-versions/queries";
import { IllustrationPromptApi, SongbookDataApi, SongDataApi } from "src/lib/contracts/api-types";

const initialDBVersion = "v0";
const catalogVersion = (version: string | null) => `${version ?? initialDBVersion}:source-display`;

const incrementalUpdateSchema = z.object({
  songDBVersion: z.string(),
  lastUpdateAt: z.coerce.date(),
});

export type SongDBResponseData = {
  songs: SongDataApi[];
  songDBVersion: string;
  lastUpdateAt: string;
  isIncremental: boolean;
};

export type BasicIllustrationPromptDB = {
  promptId: string;
  songId: string;
  createdAt: number;
  summaryPromptVersion: string;
  summaryModel: string;
  text: string;
};

export type BasicSongIllustrationDB = {
  promptId: string;
  songId: string;
  createdAt: number;
  imageModel: string;
  imageURL: string;
  thumbnailURL: string;
};

export type AllIllustrationPromptsResponseData = BasicIllustrationPromptDB[];
export type BasicSongIllustrationResponseData = BasicSongIllustrationDB[];

const snapshot = (
  c: Context<AppEnv>,
  dataset: SnapshotDataset,
  build: () => Promise<unknown>,
  variant?: string,
) =>
  cachedSnapshot({
    kv: c.env.KV,
    db: c.var.db,
    dataset,
    variant,
    build,
    waitUntil: (promise) => c.executionCtx.waitUntil(promise),
  });

// Serve the snapshot string as-is: parsing ~2 MB of JSON just to re-serialize
// it would eat the free plan's CPU budget.
async function fullCatalogResponse(
  c: Context<AppEnv>,
  songDBVersion: string,
  lastUpdateAt: string,
) {
  // songDBVersion is a KV setting, so it selects the snapshot alongside the DB watermark.
  const songsJson = await snapshot(c, "catalog", () => retrieveSongs(c.var.db), songDBVersion);
  const rest = JSON.stringify({ songDBVersion, lastUpdateAt, isIncremental: false });
  return successJSendRaw<SongDBResponseData>(c, `{"songs":${songsJson},${rest.slice(1)}`);
}

export const songDBRoutes = buildApp()
  .route("/external", externalRoutes)
  .get("/", async (c) => {
    const lastUpdateAt = new Date().toISOString();
    const songDBVersion = catalogVersion(await c.env.KV.get("songDB-version"));
    return fullCatalogResponse(c, songDBVersion, lastUpdateAt);
  })
  .get(
    "/incremental",
    zValidatorJSend("query", incrementalUpdateSchema),
    async (c) => {
      const nextUpdateAt = new Date().toISOString();
      const { lastUpdateAt, songDBVersion } = c.req.valid("query");
      const currentDBVersion = catalogVersion(await c.env.KV.get("songDB-version"));
      if (songDBVersion !== currentDBVersion)
        return fullCatalogResponse(c, currentDBVersion, nextUpdateAt);

      const songs = await retrieveSongs(c.var.db, lastUpdateAt, true);

      return successJSend(c, {
        songs,
        songDBVersion: currentDBVersion,
        lastUpdateAt: nextUpdateAt,
        isIncremental: true,
      } as SongDBResponseData);
    },
  )
  .get("/fetch/:id", async (c) => {
    const songId = c.req.param("id");
    const foundSong = await retrieveSingleSong(c.var.db, songId);

    // The app deletes its downloaded sheet only when it sees this code.
    if (!foundSong) return failJSend(c, "Song not found", 404, "SONG_NOT_FOUND");
    return successJSend(c, foundSong);
  })
  .get("/fetch/:songId/:versionId", async (c) => {
    const { songId, versionId } = c.req.param();
    const foundSong = await retrieveSingleSong(c.var.db, songId, versionId);
    if (!foundSong) return failJSend(c, "Song not found", 404, "SONG_NOT_FOUND");
    return successJSend(c, foundSong);
  })
  .get("/songbooks", async (c) =>
    successJSendRaw<SongbookDataApi[]>(c, await snapshot(c, "songbooks", () => getSongbooks(c.var.db))),
  )
  // Submissions with no published version yet, offered by search as a fallback.
  .get("/pending", async (c) => {
    if (!c.var.USER)
      return failJSend(c, "Authentication required", 401, "AUTH_REQUIRED");
    return successJSend(c, await retrievePendingSongs(c.var.db));
  })
  .get("/versions/:songId", zValidatorJSend("query", z.object({ shownVersionId: z.string().optional() })), async (c) => {
    const versions = await retrieveVersionSummaries(
      c.var.db,
      c.req.param("songId"),
      c.var.USER?.id,
      c.req.valid("query").shownVersionId,
    );
    if (!versions) return failJSend(c, "Song not found", 404, "SONG_NOT_FOUND");
    return successJSend(c, versions);
  })
  .get("/illustrations", async (c) => {
    const allIlustrations = await c.var.db
      .select({
        songId: songIllustration.songId,
        promptId: songIllustration.promptId,
        createdAt: songIllustration.createdAt,
        imageModel: songIllustration.imageModel,
        imageURL: songIllustration.imageURL,
        thumbnailURL: songIllustration.thumbnailURL,
      })
      .from(songIllustration)
      .where(not(songIllustration.deleted));

    return successJSend(
      c,
      allIlustrations.map((ai) => ({
        ...ai,
        createdAt: ai.createdAt.getTime(),
      })) as BasicSongIllustrationResponseData,
    );
  })
  .get("/prompts", async (c) => {
    const allPrompts = await c.var.db
      .select({
        promptId: illustrationPrompt.id,
        songId: illustrationPrompt.songId,
        createdAt: illustrationPrompt.createdAt,
        summaryPromptVersion: illustrationPrompt.summaryPromptVersion,
        summaryModel: illustrationPrompt.summaryModel,
        text: illustrationPrompt.text,
      })
      .from(illustrationPrompt)
      .where(not(illustrationPrompt.deleted));

    return successJSend(
      c,
      allPrompts.map((ap) => ({
        ...ap,
        createdAt: ap.createdAt.getTime(),
      })) as AllIllustrationPromptsResponseData,
    );
  })
  .get("/prompts/:id", async (c) => {
    const existingPrompt = await c.var.db
      .select()
      .from(illustrationPrompt)
      .where(eq(illustrationPrompt.id, c.req.param("id")))
      .get();

    if (!existingPrompt) {
      return failJSend(
        c,
        "Referenced prompt not found",
        404,
        "PROMPT_NOT_FOUND",
      );
    }
    return successJSend(c, existingPrompt as IllustrationPromptApi);
  });

export default songDBRoutes;
