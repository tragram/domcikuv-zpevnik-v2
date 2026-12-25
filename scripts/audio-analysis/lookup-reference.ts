/**
 * Optional: look up reference tempo/key for every exported song on songbpm.com
 * (Spotify's audio features), to cross-check the analyzer in the review on /dev.
 *
 * Writes reference.jsonl. Resumable: songs already looked up are skipped.
 * One search per 1.5 s, so ~500 songs take about 15 minutes. Spotify's tempos
 * have the same half/double ambiguity as ours; they are a hint, not the truth.
 *
 *   pnpm run audio:lookup
 */
import fs from "node:fs";

import {
  foldForSearch,
  loadReferences,
  loadSongs,
  matchingResults,
  parseSearchPage,
  REFERENCE_PATH,
  type ReferenceEntry,
} from "./common";

const DELAY_MS = 1500;

async function main() {
  const { songs } = loadSongs();
  const done = loadReferences();
  const todo = songs.filter((s) => !done.has(s.songId));
  console.log(`${songs.length} songs, ${done.size} looked up, ${todo.length} to do.`);

  const out = fs.openSync(REFERENCE_PATH, "a");
  for (const [index, song] of todo.entries()) {
    const query = foldForSearch(`${song.artist} ${song.title}`);
    let entry: ReferenceEntry = { songId: song.songId, query };
    try {
      const response = await fetch("https://songbpm.com/searches", {
        method: "POST",
        headers: { "User-Agent": "Mozilla/5.0", "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ query }),
      });
      if (response.status === 429) {
        console.log("Rate limited; stopping. Re-run later to continue.");
        break;
      }
      entry.matches = matchingResults(parseSearchPage(await response.text()), song.artist, song.title);
    } catch (error) {
      entry = { ...entry, error: String(error) };
    }
    fs.writeSync(out, JSON.stringify(entry) + "\n");
    const bpms = entry.matches?.map((m) => m.bpm).join("/") || "-";
    console.log(`[${index + 1}/${todo.length}] ${song.artist} - ${song.title}: ${bpms}`);
    await new Promise((r) => setTimeout(r, DELAY_MS));
  }
  fs.closeSync(out);
}

main().catch((e) => {
  console.error("lookup failed:", e);
  process.exitCode = 1;
});
