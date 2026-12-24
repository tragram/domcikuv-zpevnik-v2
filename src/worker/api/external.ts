import { ChordProParser } from "chordsheetjs";
import { convertToChordPro } from "src/lib/chords2chordpro";
import type { EditorSubmitSchema } from "src/lib/contracts/editor-schema";
import { externalSearchResultSchema } from "src/lib/contracts/external-search-schema";
import { songBaseId } from "src/lib/song-ids";
import { guessLanguage } from "src/lib/utils";
import { searchAllExternalServices } from "../helpers/external-search";
import {
  SkorepovaCache,
  ZPEVNIK_SKOREPOVA_CACHE_KEY,
} from "../helpers/external-search/zpevnik-skorepova";
import { setSongbookEntry } from "../helpers/favorite-helpers";
import { versionActor } from "../helpers/song-versions/revisions";
import { addIllustrationFromURL } from "../helpers/illustration-helpers";
import {
  createImportSong,
  createSong,
  getDeletedSongIds,
  retrieveSingleSong,
} from "../helpers/song-helpers";
import {
  errorJSend,
  failJSend,
  successJSend,
  zValidatorJSend,
} from "./responses";
import { buildApp } from "./utils";
import { attachKytaryParser } from "../helpers/external-search/akordy-kytary";

export const externalRoutes = buildApp()
  .get("/search", async (c) => {
    const query = c.req.query("q");
    const user = c.var.USER;

    if (!user)
      return failJSend(c, "Authentication required", 401, "AUTH_REQUIRED");
    if (!query || query.trim().length < 3) return successJSend(c, []);

    const results = await searchAllExternalServices(query, c.env);
    // Hide locally-deleted songs from external results so a deletion isn't
    // trivially undone by re-importing the same song.
    const deletedIds = await getDeletedSongIds(c.var.db);
    const visible = results.filter(
      (r) => !deletedIds.has(songBaseId(r.title, r.artist)),
    );
    return successJSend(c, visible);
  })
  .post(
    "/import",
    zValidatorJSend("json", externalSearchResultSchema),
    async (c) => {
      const { title, artist, url, sourceId, thumbnailURL } =
        c.req.valid("json");
      const db = c.var.db;
      const user = c.var.USER;

      if (!user)
        return failJSend(c, "Authentication required", 401, "AUTH_REQUIRED");

      const newSongId = songBaseId(title, artist);

      const response = await fetch(url);
      if (!response.ok) {
        const body = await response.text().catch(() => "");
        console.error("Source fetch failed", {
          url,
          status: response.status,
          cfMitigated: response.headers.get("cf-mitigated"),
          server: response.headers.get("server"),
          body: body.slice(0, 300),
        });
        return errorJSend(c, "Source fetch failed", 502);
      }
      
      let unparsedLyrics = "";
      // Set by sources whose scraper already produces ChordPro
      let finishChordPro = null as (() => string) | null;
      const rewriter = new HTMLRewriter();

      if (sourceId === "zpevnik-skorepova") {
        const originalId = c.req
          .valid("json")
          .id.replace("zpevnik-skorepova/", "");
        const cachedSongs = (await c.env.KV.get(
          ZPEVNIK_SKOREPOVA_CACHE_KEY,
          "json",
        )) as SkorepovaCache;
        const song = cachedSongs?.songs.find((s) => s.id === originalId);
        if (!song || !song.data.text) {
          return failJSend(
            c,
            "Song data not found in cache",
            404,
            "IMPORT_ERROR",
          );
        }
        unparsedLyrics = song.data.text;
      } else if (sourceId === "pisnicky-akordy") {
        rewriter.on("div#songtext pre", {
          text(text) {
            unparsedLyrics += text.text;
          },
        });
      } else if (sourceId === "cifraclub") {
        rewriter.on("pre", {
          text(text) {
            unparsedLyrics += text.text;
          },
        });
      } else if (sourceId === "akordy-kytary") {
        finishChordPro = attachKytaryParser(rewriter);
      } else {
        return failJSend(c, "Unsupported external source", 400);
      }

      await rewriter.transform(response).text();

      if (finishChordPro) unparsedLyrics = finishChordPro();

      if (!unparsedLyrics) {
        return failJSend(c, "Error scraping song lyrics", 500, "IMPORT_ERROR");
      }

      const chordPro = finishChordPro
        ? unparsedLyrics // already ChordPro
        : convertToChordPro(
            unparsedLyrics,
            // non-czech sources need to have chords converted
            ["cifraclub"].includes(sourceId),
          );
      const importedSong = await createImportSong(
        db,
        title,
        artist,
        unparsedLyrics,
        url,
        user.id,
        sourceId,
      );

      const capoMatch = unparsedLyrics.match(/(?:capo|kapo)\s*:?\s*(\d+)/i);
      const submission: EditorSubmitSchema = {
        title,
        artist,
        language: guessLanguage(chordPro) ?? null,
        chordpro: chordPro,
        key: new ChordProParser().parse(chordPro).metadata?.key ?? null,
        capo: capoMatch ? parseInt(capoMatch[1]) : null,
        range: null,
        startMelody: null,
        tempo: null,
        timeSignature: null,
        youtubeId: null,
      };

      const { newVersion: importedVersion } = await createSong(
        db,
        submission,
        user.id,
        importedSong.id,
      );
      // Imports follow the same review policy. Resolve and pin the actual
      // imported sheet even when it is pending or a non-official alternative.
      const existingSong = await retrieveSingleSong(
        db,
        newSongId,
        importedVersion.id,
      );
      if (!existingSong) throw Error("Failed to create song!");
      await setSongbookEntry(db, user.id, existingSong.id, {
        pinnedVersionId: importedVersion.id,
      });

      // The thumbnail address comes from the client and the picture is shown to
      // everyone without review, so only an admin's import may set it, and never
      // over an existing one. Trusted users add pictures by generating them.
      if (
        thumbnailURL &&
        !existingSong.currentIllustration &&
        (await versionActor(db, user.id)).isAdmin
      ) {
        try {
          await addIllustrationFromURL(
            db,
            existingSong.id,
            sourceId,
            thumbnailURL,
            c.env,
          );
        } catch {
          // Non-fatal, continue
        }
      }

      return successJSend(c, {
        songId: existingSong.id,
        versionId: existingSong.versionId,
      });
    },
  );
