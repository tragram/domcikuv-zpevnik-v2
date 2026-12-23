/**
 * Step 3: combine songs.json with the analyzer's results.jsonl into
 * suggestions.csv for review.
 *
 * Safe to re-run at any time; it overwrites suggestions.csv, so finish (or
 * copy) a review in progress first.
 *
 *   pnpm run audio:report
 */
import fs from "node:fs";

import {
  buildSuggestion,
  CSV_PATH,
  loadResults,
  loadSongs,
  toCsv,
} from "./common";

function main() {
  const { songs } = loadSongs();
  const results = loadResults();
  const rows = songs
    .map((song) => buildSuggestion(song, results.get(song.youtubeId)))
    .sort((a, b) => a.artist.localeCompare(b.artist, "cs") || a.title.localeCompare(b.title, "cs"));

  try {
    fs.writeFileSync(CSV_PATH, toCsv(rows), "utf-8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EBUSY") {
      console.error("suggestions.csv is open in another program (Excel?). Close it and re-run.");
      process.exit(1);
    }
    throw e;
  }

  const count = (column: "apply_tempo" | "apply_time" | "apply_key") =>
    rows.filter((r) => r[column] === "y").length;
  const analyzed = rows.filter((r) => r.tempo || r.audio_key).length;
  const failed = rows.filter((r) => !r.tempo && !r.audio_key && r.note && r.note !== "not analyzed yet").length;
  console.log(`✅ Wrote ${rows.length} rows to suggestions.csv.`);
  console.log(`   Analyzed:      ${analyzed}`);
  console.log(`   Failed:        ${failed}`);
  console.log(`   Not analyzed:  ${rows.length - analyzed - failed}`);
  console.log(`   Pre-ticked:    tempo ${count("apply_tempo")}, time ${count("apply_time")}, key ${count("apply_key")}`);
  console.log("\nReview it, then `pnpm run audio:apply` (dry run) and `pnpm run audio:apply -- --apply`.");
}

main();
