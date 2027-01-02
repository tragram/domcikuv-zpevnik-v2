/**
 * Writes sheets edited in songs/ to the REMOTE DB, so that the nightly sync
 * doesn't replace them with the old ones.
 *
 * The words and chords, title, artists, tags, film and original are written,
 * nothing else. The edits are everything in songs/ that differs from the last nightly export in git
 * (or from --base). A sheet where the same field was edited in production since
 * then is skipped and listed: merge it by hand. Every write is a new revision, so the old sheet stays in the history.
 *
 * Dry run by default; pass --apply to write. Safe to run again after a failure.
 *
 *   pnpm run sheets:push            # preview
 *   pnpm run sheets:push -- --apply # write to the REMOTE DB
 *
 *   --local            use the local dev DB instead
 *   --base <commit>    the export that the edits started from
 *   --editor <email>   admin shown as the author (default: git user.email)
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import yaml from "js-yaml";

import type { AppDatabase } from "../src/lib/db/database";
import { song, songRevision, songVersion, user, type SongVersionDB } from "../src/lib/db/schema";
import { normalizeTags, unknownTags } from "../src/lib/song-tags";
import { renderWarnings } from "../src/web/features/Editor/sheet-review";
import { isFirstImportedSheetEdit, reviseVersion } from "../src/worker/helpers/song-versions/revisions";
import { parseSnapshotSheet, songManifestSchema } from "./shared/song-snapshot";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SYNC_COMMIT = "automated database and assets sync";
const BATCH_SIZE = 50; // D1 limits bound parameters per statement

type PushedContent = Pick<SongVersionDB, (typeof pushedFields)[number]>;
const pushedFields = ["title", "artist", "tags", "featuredIn", "originalSong", "chordpro"] as const;

export interface SheetEdit {
  file: string;
  versionId: string;
  /** Revision that the export contained. */
  revision: number;
  /** Only the edited fields, with their new values. */
  changes: Partial<PushedContent>;
}

export interface PushPlan {
  writes: { edit: SheetEdit; version: SongVersionDB }[];
  /** Already in the DB. `stale`: an interrupted run didn't announce it to the apps. */
  done: { edit: SheetEdit; songId: string; stale: boolean }[];
  skipped: { file: string; reason: string }[];
  /** Files with open suggestions, which will have to be compared with the new sheet. */
  suggestions: string[];
}

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });

const pushedContent = ({ metadata, chordpro }: ReturnType<typeof parseSnapshotSheet>): PushedContent =>
  ({
    title: metadata.title, artist: metadata.artist, tags: normalizeTags(metadata.tag),
    featuredIn: metadata.featuredIn ?? null, originalSong: metadata.originalSong ?? null, chordpro,
  });
const changedFields = (edit: SheetEdit) => pushedFields.filter((field) => field in edit.changes);

/** The edit, problems that stop the run, and edits of other headers, which aren't pushed. */
export function readEdit(file: string, oldSheet: string, newSheet: string, oldManifest: string) {
  const manifest = songManifestSchema.parse(yaml.load(oldManifest));
  const entry = manifest.versions[path.basename(file, ".pro")];
  if (!entry) throw new Error(`${file} is not in song.yaml of the base export`);
  const before = parseSnapshotSheet(oldSheet.replaceAll("\r\n", "\n"));
  const after = parseSnapshotSheet(newSheet.replaceAll("\r\n", "\n"));
  const known = renderWarnings(before.chordpro);
  const ignored = new Set(["createdAt", "updatedAt", "illustrationId", "promptId", "title", "artist", "tag", "featuredIn", "originalSong"]);
  const [oldContent, newContent] = [pushedContent(before), pushedContent(after)];
  const changes = Object.fromEntries(pushedFields
    .filter((field) => oldContent[field] !== newContent[field]).map((field) => [field, newContent[field]]));
  return {
    edit: { file, versionId: entry.id, revision: entry.revision, changes } satisfies SheetEdit,
    warnings: [
      ...unknownTags(after.metadata.tag ?? "").map((tag) => `Unknown tag: ${tag}`),
      ...(after.chordpro ? [] : ["The sheet is empty"]),
      ...renderWarnings(after.chordpro).filter((warning) => !known.includes(warning)),
    ],
    headers: [...new Set([...Object.keys(before.metadata), ...Object.keys(after.metadata)])]
      .filter((name) => !ignored.has(name) && before.metadata[name] !== after.metadata[name]),
  };
}

export function collectEdits(base: string) {
  const edits: SheetEdit[] = [];
  const problems: string[] = [];
  const headers: string[] = [];
  const files = git("diff", "--name-status", "--no-renames", "-z", base, "--", "songs").split("\0");
  for (let i = 0; i + 1 < files.length; i += 2) {
    const [status, file] = [files[i], files[i + 1]];
    if (!file.endsWith(".pro")) continue;
    if (status !== "M") {
      problems.push(`${file}: added or deleted; do that in the app`);
      continue;
    }
    const read = readEdit(
      file,
      git("show", `${base}:${file}`),
      fs.readFileSync(path.join(ROOT, file), "utf8"),
      git("show", `${base}:${path.posix.dirname(file)}/song.yaml`),
    );
    problems.push(...read.warnings.map((warning) => `${file}: ${warning}`));
    if (read.headers.length) headers.push(`${file}: ${read.headers.join(", ")}`);
    if (changedFields(read.edit).length) edits.push(read.edit);
  }
  return { edits, problems, headers };
}

const batches = <T>(items: T[]) =>
  Array.from({ length: Math.ceil(items.length / BATCH_SIZE) }, (_, i) => items.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE));

export async function planPush(db: AppDatabase, edits: SheetEdit[]): Promise<PushPlan> {
  const plan: PushPlan = { writes: [], done: [], skipped: [], suggestions: [] };
  const rows = new Map<string, { version: SongVersionDB; songUpdatedAt: Date; deleted: boolean }>();
  for (const batch of batches(edits)) {
    const found = await db
      .select({ version: songVersion, songUpdatedAt: song.updatedAt, deleted: song.deleted })
      .from(songVersion)
      .innerJoin(song, eq(song.id, songVersion.songId))
      .where(inArray(songVersion.id, batch.map((edit) => edit.versionId)));
    for (const row of found) rows.set(row.version.id, row);
  }

  // A higher revision alone is no conflict: maybe only the tempo was edited.
  const exported = new Map<string, PushedContent>();
  const moved = edits.filter((edit) => (rows.get(edit.versionId)?.version.revision ?? edit.revision) !== edit.revision);
  for (const batch of batches(moved)) {
    const snapshots = await db
      .select({ id: songRevision.id, versionId: songRevision.versionId, number: songRevision.number, content: songRevision.content })
      .from(songRevision)
      .where(inArray(songRevision.versionId, batch.map((edit) => edit.versionId)));
    for (const row of snapshots) exported.set(`${row.versionId}:${row.number}`, row.content);
  }

  const suggestions = new Set((await db
    .select({ parentId: songVersion.parentId })
    .from(songVersion)
    .where(and(eq(songVersion.status, "pending"), isNotNull(songVersion.parentId)))).map((row) => row.parentId));

  for (const edit of edits) {
    const row = rows.get(edit.versionId);
    const original = exported.get(`${edit.versionId}:${edit.revision}`);
    // Without what an earlier push already wrote.
    const fields = changedFields(edit).filter((field) => row?.version[field] !== edit.changes[field]);
    const skip = (reason: string) => plan.skipped.push({ file: edit.file, reason });
    if (!row || row.deleted) skip("the song is no longer in the DB");
    else if (row.version.status !== "published" || row.version.mergedIntoVersionId) skip("this version is no longer published");
    else if (!fields.length)
      plan.done.push({ edit, songId: row.version.songId, stale: row.songUpdatedAt < row.version.updatedAt });
    else if (row.version.revision !== edit.revision &&
      fields.some((field) => original?.[field] !== row.version[field])) skip("edited in the DB since the export");
    else {
      plan.writes.push({ edit, version: row.version });
      if (suggestions.has(edit.versionId)) plan.suggestions.push(edit.file);
    }
  }
  return plan;
}

export async function applyPush(db: AppDatabase, plan: PushPlan, editorId: string, log = (_: string) => {}) {
  // The apps download only songs with a new date.
  const announce = (songId: string) => db.update(song).set({ updatedAt: new Date() }).where(eq(song.id, songId));
  for (const { songId, stale } of plan.done) if (stale) await announce(songId);
  let written = 0;
  for (const { edit, version } of plan.writes) {
    const next = { ...version, ...edit.changes };
    // As in the editor: whoever first edits an imported sheet becomes its author.
    const author = await isFirstImportedSheetEdit(db, version, next) ? { userId: editorId } : {};
    try {
      // Fails if the version was edited since the plan was made.
      await reviseVersion(db, version, { ...edit.changes, ...author }, editorId);
    } catch (error) {
      throw new Error(`${edit.file} could not be written (${written} sheets were). Run the preview again.`, { cause: error });
    }
    await announce(version.songId);
    if (++written % 25 === 0) log(`  ${written}/${plan.writes.length}...`);
  }
  return written;
}

const list = (title: string, lines: string[]) => {
  if (lines.length) console.log(`\n${title} (${lines.length}):\n${lines.map((line) => `  ${line}`).join("\n")}`);
};

async function run(db: AppDatabase, options: { apply?: boolean; base?: string; editor?: string }, target: string) {
  const base = git("rev-parse", "--verify", `${options.base ?? git("log", "-1", `--grep=${SYNC_COMMIT}`, "--format=%H").trim()}^{commit}`).trim();
  console.log(`Compared with: ${git("log", "-1", "--format=%h %cs %s", base).trim()}\nDatabase:      ${target}`);

  const { edits, problems, headers } = collectEdits(base);
  if (problems.length) {
    list("Fix these first, nothing was written", problems);
    process.exitCode = 1;
    return;
  }
  const email = options.editor ?? git("config", "user.email").trim();
  const [editor] = await db.select({ id: user.id, isAdmin: user.isAdmin }).from(user).where(eq(user.email, email));
  if (!editor?.isAdmin) throw new Error("The editor is not an admin in this DB. Pass --editor <email>.");

  const plan = await planPush(db, edits);
  list(options.apply ? "Writing" : "Would write", plan.writes.map(({ edit }) =>
    `${edit.file}: ${changedFields(edit).map((field) => (field === "chordpro" ? "text" : field)).join(", ")}`));
  list("SKIPPED, merge by hand", plan.skipped.map(({ file, reason }) => `${file}: ${reason}`));
  list("Have open suggestions, which will be outdated", plan.suggestions);
  list("Edits of other headers, which are NOT pushed", headers);
  console.log(`\nEdited sheets: ${edits.length}, to write: ${plan.writes.length}, skipped: ${plan.skipped.length}, already in the DB: ${plan.done.length}`);

  if (!options.apply) {
    console.log("Preview only, nothing was written. Use `git diff` to see the edits and `-- --apply` to write them.");
    return;
  }
  const written = await applyPush(db, plan, editor.id, console.log);
  console.log(`✅ Wrote ${written} sheets. Now run the "Database & Assets Sync" workflow.`);
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== "--"),
    options: { apply: { type: "boolean" }, local: { type: "boolean" }, base: { type: "string" }, editor: { type: "string" } },
  });
  if (values.local) {
    const { D1Helper } = await import("@nerdfolio/drizzle-d1-helpers");
    await D1Helper.get("DB").useLocalD1((db) => run(db as unknown as AppDatabase, values, "local dev DB"));
  } else {
    const { db } = await import("./shared/remote-db");
    await run(db as unknown as AppDatabase, values, "PRODUCTION");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("sheets:push failed:", error);
    process.exit(1);
  });
}
