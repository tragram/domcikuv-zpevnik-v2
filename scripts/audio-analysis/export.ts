/**
 * Step 1: export every live song that has a YouTube video, with its current
 * tempo / time signature / key / capo, to songs.json for analyze.py.
 *
 * Read-only against the REMOTE DB. The remote DB needs migration
 * 0018_time_signature applied first (`pnpm run db:migrate:remote`).
 *
 *   pnpm run audio:export
 */
import fs from "node:fs";
import { and, eq, isNotNull } from "drizzle-orm";

import { song, songVersion } from "../../src/lib/db/schema";
import { db } from "../shared/remote-db";
import { guessKeyFromChords } from "../shared/transpose";
import { SONGS_PATH, type ExportedSong, type SongsFile } from "./common";

async function main() {
  console.log("Fetching songs with a YouTube video from the remote DB...");
  const rows = await db
    .select({
      songId: song.id,
      versionId: songVersion.id,
      title: songVersion.title,
      artist: songVersion.artist,
      youtubeId: songVersion.youtubeId,
      key: songVersion.key,
      capo: songVersion.capo,
      tempo: songVersion.tempo,
      timeSignature: songVersion.timeSignature,
      chordpro: songVersion.chordpro,
    })
    .from(song)
    .innerJoin(songVersion, eq(song.currentVersionId, songVersion.id))
    .where(and(eq(song.deleted, false), isNotNull(songVersion.youtubeId)));

  const songs: ExportedSong[] = rows.map((row) => ({
    songId: row.songId,
    versionId: row.versionId,
    title: row.title,
    artist: row.artist,
    youtubeId: row.youtubeId!,
    key: row.key ?? null,
    capo: row.capo ?? null,
    tempo: row.tempo ?? null,
    timeSignature: row.timeSignature ?? null,
    chordKey: guessKeyFromChords(row.chordpro),
  }));

  const file: SongsFile = { exportedAt: new Date().toISOString(), songs };
  fs.writeFileSync(SONGS_PATH, JSON.stringify(file, null, 2), "utf-8");

  const missing = (field: "tempo" | "timeSignature" | "key") =>
    songs.filter((s) => !s[field]).length;
  console.log(`\n✅ Wrote ${songs.length} songs to songs.json.`);
  console.log(`   Without tempo:          ${missing("tempo")}`);
  console.log(`   Without time signature: ${missing("timeSignature")}`);
  console.log(`   Without key:            ${missing("key")}`);
  console.log("\nNext: `pnpm run audio:analyze`");
}

main().catch((e) => {
  console.error("export failed:", e);
  // exitCode, not exit(): exiting with fetch handles still closing trips a
  // libuv assertion on Windows.
  process.exitCode = 1;
});
