/**
 * Step 4: write the ticked suggestions from suggestions.csv to the REMOTE DB.
 *
 * For every row, each ticked apply_* column writes the value in the matching
 * column (tempo / time / key), which you may have edited. A field is written
 * only if the song's current version and that field are unchanged since
 * `audio:export`, so edits made in the meantime are never overwritten.
 * Keys are only filled in where none is set: the key labels the chart, so
 * replacing one would need the chords transposed (use `yt:push` for that).
 *
 * Dry run by default; pass --apply to write.
 *
 *   pnpm run audio:apply            # preview
 *   pnpm run audio:apply -- --apply # write to the REMOTE DB
 */
import fs from "node:fs";
import { eq, inArray } from "drizzle-orm";

import type { AppDatabase } from "../../src/lib/db/database";
import { song, songVersion } from "../../src/lib/db/schema";
import { Key } from "../../src/lib/musicTypes";
import { normalizeTimeSignature } from "../../src/lib/time-signature";
import { reviseVersion } from "../../src/worker/helpers/song-versions/revisions";
import { db } from "../shared/remote-db";
import { CSV_PATH, isTicked, loadSongs, parseCsv } from "./common";

type FieldSet = { tempo?: string; timeSignature?: string; key?: string };

const show = (v: string | null | undefined) => (v ? v : "∅");

async function main() {
  const apply = process.argv.includes("--apply");
  if (!fs.existsSync(CSV_PATH)) {
    console.error("No suggestions.csv found. Run `pnpm run audio:report` first.");
    process.exit(1);
  }
  const exported = new Map(loadSongs().songs.map((s) => [s.songId, s]));
  const rows = parseCsv(fs.readFileSync(CSV_PATH, "utf-8"));

  // Validate every ticked value first, so a typo stops the run before any write.
  const problems: string[] = [];
  const wanted: { songId: string; label: string; set: FieldSet }[] = [];
  for (const [index, row] of rows.entries()) {
    const line = index + 2; // header is line 1
    const label = `${row.artist} — ${row.title}`;
    const set: FieldSet = {};
    const base = exported.get(row.songId);
    const anyTicked = isTicked(row.apply_tempo) || isTicked(row.apply_time) || isTicked(row.apply_key);
    if (!anyTicked) continue;
    if (!base) {
      problems.push(`line ${line} (${label}): song ${row.songId} is not in songs.json`);
      continue;
    }

    if (isTicked(row.apply_tempo)) {
      const bpm = Number(row.tempo);
      if (!Number.isInteger(bpm) || bpm < 20 || bpm > 400) {
        problems.push(`line ${line} (${label}): tempo "${row.tempo}" is not a whole BPM between 20 and 400`);
      } else {
        set.tempo = String(bpm);
      }
    }
    if (isTicked(row.apply_time)) {
      const time = normalizeTimeSignature(row.time ?? "");
      // Excel turns "3/4" into a date; this catches that too.
      if (!time) problems.push(`line ${line} (${label}): time "${row.time}" is not a time signature like 3/4`);
      else set.timeSignature = time;
    }
    if (isTicked(row.apply_key)) {
      const key = Key.parse(row.key ?? "", true);
      if (!key) problems.push(`line ${line} (${label}): key "${row.key}" is not a key like C, F# or Am`);
      else if (base.key) problems.push(`line ${line} (${label}): already has key ${base.key}; keys are only filled in, never replaced`);
      else set.key = key.toString();
    }
    wanted.push({ songId: row.songId, label, set });
  }
  if (problems.length) {
    console.error(`Fix these rows in suggestions.csv first:\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  if (wanted.length === 0) {
    console.log("No ticked suggestions. Nothing to do.");
    return;
  }

  // Fresh current versions, to skip anything edited since the export.
  const BATCH_SIZE = 100; // D1 limits bound parameters per statement
  const ids = wanted.map((w) => w.songId);
  const current = new Map<string, { versionId: string | null; tempo: string | null; timeSignature: string | null; key: string | null; revision: number }>();
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const batch = await db
      .select({
        songId: song.id,
        versionId: song.currentVersionId,
        revision: songVersion.revision,
        tempo: songVersion.tempo,
        timeSignature: songVersion.timeSignature,
        key: songVersion.key,
      })
      .from(song)
      .innerJoin(songVersion, eq(song.currentVersionId, songVersion.id))
      .where(inArray(song.id, ids.slice(i, i + BATCH_SIZE)));
    for (const row of batch) current.set(row.songId, row);
  }

  const changes: { songId: string; versionId: string; revision: number; label: string; set: FieldSet; summary: string[] }[] = [];
  const skipped: string[] = [];
  for (const { songId, label, set } of wanted) {
    const base = exported.get(songId)!;
    const now = current.get(songId);
    if (!now || now.versionId !== base.versionId) {
      skipped.push(`${label}: current version changed since export`);
      continue;
    }
    const write: FieldSet = {};
    const summary: string[] = [];
    for (const field of ["tempo", "timeSignature", "key"] as const) {
      const value = set[field];
      if (value === undefined) continue;
      if ((now[field] ?? null) !== (base[field] ?? null)) {
        skipped.push(`${label}: ${field} edited since export (${show(base[field])} → ${show(now[field])})`);
      } else if (value !== now[field]) {
        write[field] = value;
        summary.push(`${field} ${show(now[field])}→${value}`);
      }
    }
    if (summary.length) {
      changes.push({ songId, versionId: now.versionId, revision: now.revision, label, set: write, summary });
    }
  }

  console.log(`Rows with ticks:  ${wanted.length}`);
  console.log(`Songs to update:  ${changes.length}`);
  if (skipped.length) {
    console.log(`Skipped:          ${skipped.length}`);
    for (const s of skipped) console.log(`  ⚠ ${s}`);
  }
  if (changes.length === 0) {
    console.log("\nNothing to write.");
    return;
  }

  if (!apply) {
    console.log("\nPreview:");
    for (const ch of changes) console.log(`  ${ch.label}: ${ch.summary.join(", ")}`);
    console.log("\nDry run only. Re-run with `-- --apply` to write to the REMOTE DB.");
    return;
  }

  const database = db as unknown as AppDatabase;
  let done = 0;
  for (const ch of changes) {
    const [base] = await db.select().from(songVersion).where(eq(songVersion.id, ch.versionId));
    if (!base || base.revision !== ch.revision) {
      throw new Error(`Version changed for ${ch.label} during the run; re-run the preview.`);
    }
    await reviseVersion(database, base, ch.set, base.userId, ch.versionId);
    await db.update(song).set({ updatedAt: new Date() }).where(eq(song.id, ch.songId));
    done++;
    if (done % 25 === 0) console.log(`  ${done}/${changes.length}...`);
  }
  console.log(`\n✅ Updated ${done} songs on the remote DB.`);
}

main().catch((e) => {
  console.error("apply failed:", e);
  process.exit(1);
});
