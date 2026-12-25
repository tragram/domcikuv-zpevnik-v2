import { db } from "../shared/remote-db";
import { reviseVersion } from "../../src/worker/helpers/song-versions/revisions";
import type { AppDatabase } from "../../src/lib/db/database";
/**
 * Step 3 — write reviewed metadata back to the REMOTE DB.
 *
 * Only saved fields are considered, and only those that actually differ from the
 * current DB value are written to the song's CURRENT version row:
 *   - youtube_id
 *   - capo
 *   - tempo, time_signature
 *   - key — and when the key changes the inline chords (and range / start melody)
 *     are TRANSPOSED to the new key, using the same logic as the editor.
 *
 * Songs whose tempo nobody has reviewed (not saved, empty in the DB) get the
 * detected tempo + time signature from the audio analysis (the review page's
 * opinion). They're recorded in youtube-links.json as unverified (autoTempo /
 * autoTimeSignature), so the review page keeps them in its todo lists. Pass
 * --saved-only to skip them.
 *
 * Dry-run by default; pass --apply to actually write.
 *
 *   pnpm run yt:push            # preview what would change
 *   pnpm run yt:push -- --apply # write to the remote DB
 */
import { eq, inArray } from "drizzle-orm";
import { song, songVersion } from "../../src/lib/db/schema";
import { normalizeTimeSignature } from "../../src/lib/time-signature";
import { audioInfo, loadAudioContext } from "./audio-info";
import { loadData, parseYoutubeId, saveData } from "./common";
import { transposeChords } from "../../src/lib/chords";
import { Key, transposeMelody, transposeRange } from "../../src/lib/musicTypes";
import { guessKeyFromChords, keyStepsBetween } from "../shared/transpose";

type FieldSet = {
  youtubeId?: string | null;
  key?: string | null;
  capo?: number | null;
  tempo?: string | null;
  timeSignature?: string | null;
  chordpro?: string;
  range?: string | null;
  startMelody?: string | null;
};

const show = (v: string | number | null | undefined) =>
  v === null || v === undefined || v === "" ? "∅" : String(v);

async function main() {
  const apply = process.argv.includes("--apply");
  const savedOnly = process.argv.includes("--saved-only");
  const data = loadData();
  if (!data) {
    console.error("No youtube-links.json found. Run `pnpm run yt:fetch` first.");
    process.exit(1);
  }

  // Detected tempo + meter for songs nobody has reviewed yet.
  const audio = loadAudioContext();
  const detected = new Map<string, { tempo: string; timeSignature: string; level: string }>();
  if (!savedOnly) {
    for (const i of data.items) {
      if (i.tempoSaved || i.timeSignatureSaved || i.dbTempo) continue;
      const o = audioInfo(i.songId, i.youtubeId ?? i.dbYoutubeId, audio)?.opinion;
      if (o) detected.set(i.songId, { tempo: String(o.tempo), timeSignature: o.timeSignature, level: o.level });
    }
  }

  // Songs with a saved field, plus the ones that get a detected tempo.
  const candidates = data.items.filter(
    (i) =>
      i.youtubeSaved || i.keySaved || i.capoSaved || i.tempoSaved || i.timeSignatureSaved || detected.has(i.songId),
  );
  if (candidates.length === 0) {
    console.log("No saved fields to push. Nothing to do.");
    return;
  }

  // Fresh current-version values (incl. chordpro) for the candidate songs, so we
  // diff/transpose against live data and never write to a stale version.
  const songIds = candidates.map((c) => c.songId);
  // D1 rejects statements with too many bound parameters, so fetch in batches.
  const BATCH_SIZE = 100;
  const rows: {
    songId: string;
    versionId: string | null;
    revision: number;
    youtubeId: string | null;
    key: string | null;
    capo: number | null;
    tempo: string | null;
    timeSignature: string | null;
    range: string | null;
    startMelody: string | null;
    chordpro: string;
  }[] = [];
  for (let i = 0; i < songIds.length; i += BATCH_SIZE) {
    const batch = songIds.slice(i, i + BATCH_SIZE);
    const batchRows = await db
      .select({
        songId: song.id,
        versionId: song.currentVersionId,
        revision: songVersion.revision,
        youtubeId: songVersion.youtubeId,
        key: songVersion.key,
        capo: songVersion.capo,
        tempo: songVersion.tempo,
        timeSignature: songVersion.timeSignature,
        range: songVersion.range,
        startMelody: songVersion.startMelody,
        chordpro: songVersion.chordpro,
      })
      .from(song)
      .innerJoin(songVersion, eq(song.currentVersionId, songVersion.id))
      .where(inArray(song.id, batch));
    rows.push(...batchRows);
  }
  const dbBySong = new Map(rows.map((r) => [r.songId, r]));

  const changes: {
    songId: string;
    versionId: string;
    revision: number;
    title: string;
    artist: string;
    set: FieldSet;
    summary: string[];
    /** Detected values written unreviewed. */
    auto?: { tempo: string; timeSignature: string | null };
  }[] = [];
  let invalidYt = 0;
  let invalidMeta = 0;
  let missing = 0;

  for (const item of candidates) {
    const cur = dbBySong.get(item.songId);
    if (!cur || !cur.versionId) {
      missing++;
      continue;
    }
    const set: FieldSet = {};
    const summary: string[] = [];
    let auto: { tempo: string; timeSignature: string | null } | undefined;

    // Unreviewed: fill an empty tempo (and an empty time signature) from the detection.
    const det = detected.get(item.songId);
    if (det && !cur.tempo) {
      set.tempo = det.tempo;
      auto = { tempo: det.tempo, timeSignature: null };
      if (!cur.timeSignature) {
        set.timeSignature = det.timeSignature;
        auto.timeSignature = det.timeSignature;
      }
      summary.push(
        `detected tempo ${det.tempo}` + (auto.timeSignature ? `, time ${auto.timeSignature}` : "") + ` [${det.level}]`,
      );
    }

    if (item.youtubeSaved) {
      const target = item.youtubeId ? parseYoutubeId(item.youtubeId) : null;
      if (item.youtubeId && !target) {
        invalidYt++;
      } else if (target !== (cur.youtubeId ?? null)) {
        set.youtubeId = target;
        summary.push(`youtube ${show(cur.youtubeId)}→${show(target)}`);
      }
    }

    if (item.capoSaved && (item.capo ?? null) !== (cur.capo ?? null)) {
      set.capo = item.capo ?? null;
      summary.push(`capo ${show(cur.capo)}→${show(item.capo)}`);
    }

    if (item.tempoSaved) {
      // Whole BPM, same range the metronome accepts; empty clears it.
      const target = item.tempo ? String(Math.round(Number(item.tempo))) : null;
      if (target !== null && !(Number(target) >= 20 && Number(target) <= 400)) {
        invalidMeta++;
        summary.push(`⚠ tempo "${item.tempo}" skipped`);
      } else if (target !== (cur.tempo ?? null)) {
        set.tempo = target;
        summary.push(`tempo ${show(cur.tempo)}→${show(target)}`);
      }
    }

    if (item.timeSignatureSaved) {
      const target = item.timeSignature ? normalizeTimeSignature(item.timeSignature) : null;
      if (item.timeSignature && !target) {
        invalidMeta++;
        summary.push(`⚠ time "${item.timeSignature}" skipped`);
      } else if (target !== (cur.timeSignature ?? null)) {
        set.timeSignature = target;
        summary.push(`time ${show(cur.timeSignature)}→${show(target)}`);
      }
    }

    if (item.keySaved && (item.key ?? null) !== (cur.key ?? null)) {
      const target = item.key ?? null;
      set.key = target;
      summary.push(`key ${show(cur.key)}→${show(target)}`);

      if (target) {
        // Transpose the chords to the new key. Source key = current DB key, or a
        // best-effort guess from the first chord.
        const source = cur.key || guessKeyFromChords(cur.chordpro);
        if (!source) {
          summary.push("⚠ no source key — chords NOT transposed");
        } else {
          const steps = keyStepsBetween(source, target);
          if (steps === null) {
            summary.push("⚠ unparseable key — chords NOT transposed");
          } else if (steps !== 0) {
            set.chordpro = transposeChords(cur.chordpro, Key.parse(source)!, Key.parse(target)!);
            if (cur.range) set.range = transposeRange(cur.range, steps) ?? cur.range;
            if (cur.startMelody)
              set.startMelody = transposeMelody(cur.startMelody, steps);
            summary.push(`transpose ${steps > 0 ? "+" : ""}${steps} st`);
          }
        }
      }
    }

    if (Object.keys(set).length > 0) {
      changes.push({
        songId: item.songId,
        versionId: cur.versionId,
        revision: cur.revision,
        title: item.title,
        artist: item.artist,
        set,
        summary,
        auto,
      });
    }
  }

  console.log(`Candidates:          ${candidates.length}`);
  if (missing) console.log(`No current version:  ${missing}`);
  if (invalidYt) console.log(`Invalid YouTube ids: ${invalidYt}`);
  if (invalidMeta) console.log(`Invalid tempo/time:  ${invalidMeta}`);
  const autoCount = changes.filter((c) => c.auto).length;
  console.log(`Songs to update:     ${changes.length}`);
  console.log(`  reviewed by you:   ${changes.length - autoCount}`);
  console.log(`  detected, unreviewed: ${autoCount}${savedOnly ? "" : " (--saved-only skips these)"}`);
  const noDetection = data.items.filter((i) => !i.tempoSaved && !i.dbTempo && !detected.has(i.songId)).length;
  if (!savedOnly && noDetection) console.log(`No tempo at all:     ${noDetection} (no analysis)`);

  if (changes.length === 0) {
    console.log("\nNothing to write.");
    return;
  }

  if (!apply) {
    const ordered = [...changes.filter((c) => !c.auto), ...changes.filter((c) => c.auto)];
    const all = process.argv.includes("--all");
    console.log(`\nPreview (${all ? "all" : "first 40; --all for every song"}):`);
    for (const ch of all ? ordered : ordered.slice(0, 40)) {
      console.log(`  ${ch.artist} — ${ch.title}: ${ch.summary.join(", ")}`);
    }
    if (!all && changes.length > 40) console.log(`  ...and ${changes.length - 40} more`);
    console.log("\nDry run only. Re-run with `-- --apply` to write to the REMOTE DB.");
    return;
  }

  // Unreviewed detections are remembered locally so the review page keeps them in its todos.
  const byId = new Map(data.items.map((i) => [i.songId, i]));
  let done = 0;
  try {
    for (const ch of changes) {
      const database = db as unknown as AppDatabase;
      const current = await db.select().from(songVersion).where(eq(songVersion.id, ch.versionId));
      const base = current[0];
      if (!base || base.revision !== ch.revision) throw new Error(`Version changed for ${ch.songId}; rerun the preview.`);
      await reviseVersion(database, base, ch.set, base.userId, ch.versionId);
      await db.update(song).set({ updatedAt: new Date() }).where(eq(song.id, ch.songId));
      const item = byId.get(ch.songId);
      if (item && ch.auto) {
        item.autoTempo = ch.auto.tempo;
        item.dbTempo = ch.auto.tempo;
        item.tempo = ch.auto.tempo;
        if (ch.auto.timeSignature) {
          item.autoTimeSignature = ch.auto.timeSignature;
          item.dbTimeSignature = ch.auto.timeSignature;
          item.timeSignature = ch.auto.timeSignature;
        }
      }
      done++;
      if (done % 25 === 0) console.log(`  ${done}/${changes.length}...`);
    }
  } finally {
    saveData(data);
  }

  console.log(`\n✅ Updated ${done} songs on the remote DB.`);
  console.log(
    "\nRemember to click 'Reset DB Version' in the Admin Dashboard so cached " +
      "clients pick up the changes.",
  );
}

main().catch((e) => {
  console.error("push failed:", e);
  process.exit(1);
});
