import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as schema from "../src/lib/db/schema";
import type { AppDatabase } from "../src/lib/db/database";
import { reviseVersion } from "../src/worker/helpers/song-versions/revisions";
import { songIllustrationFixture, versionHistoryFixture } from "../src/worker/helpers/song-versions/history.test-fixture";
import { applyPush, planPush, readEdit } from "./push-sheets";

const OLD = "[C]Hello world";
const NEW = "[C]Hello\n[G]world";
const edit = { file: "songs/song/v1.pro", versionId: "v", revision: 1, changes: { chordpro: NEW } };
const past = new Date("2026-01-01T00:00:00Z");

let sqlite: DatabaseSync;
let db: AppDatabase;
const version = async () => (await db.select().from(schema.songVersion).where(eq(schema.songVersion.id, "v")))[0];

beforeEach(async () => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(versionHistoryFixture);
  sqlite.exec(songIllustrationFixture);
  for (const name of ["0008_sturdy_morgan_stark", "0009_living_snowbird", "0012_unique_import_copies", "0018_time_signature", "0019_songbook_changes", "0020_song_tags", "0021_song_origins"])
    sqlite.exec(readFileSync(`drizzle/${name}.sql`, "utf8"));
  db = drizzle(async (query, params, method) => {
    const statement = sqlite.prepare(query);
    statement.setReturnArrays(true);
    const rows = statement.all(...params) as unknown as unknown[][];
    return { rows: method === "get" ? rows[0]! : rows };
  }, { schema }) as unknown as AppDatabase;
  for (const id of ["owner", "admin"])
    await db.insert(schema.user).values({ id, name: id, email: `${id}@example.test`, isAdmin: id === "admin" });
  await db.insert(schema.song).values({ id: "song", updatedAt: past });
  await db.insert(schema.songVersion).values({ id: "v", songId: "song", title: "Song", artist: "Artist", chordpro: OLD, status: "published", userId: "owner", updatedAt: past });
});
afterEach(() => sqlite.close());

describe("readEdit", () => {
  const manifest = "songId: song\nofficial: v1\nprompts: []\nversions:\n  v1:\n    id: v\n    createdAt: '2026-01-01T00:00:00.000Z'\n    updatedAt: '2026-01-01T00:00:00.000Z'\n    revision: 1\n";
  const header = (key: string) => `{title: Song}\n{artist: Artist}\n{key: ${key}}\n\n`;

  it("takes the words and chords, whatever the line endings, but not the other headers", () => {
    const read = readEdit(edit.file, header("C") + OLD, (header("G") + NEW).replaceAll("\n", "\r\n"), manifest);
    expect(read).toEqual({ edit, warnings: [], headers: ["key"] });
  });

  it("takes repeated artists, tags, the film and the original", () => {
    const tagged = header("C").replace("{artist: Artist}", "{artist: Artist}\n{artist: Other}\n{tag: folk}\n{tag: musical}\n{featuredIn: Rebelové}\n{originalSong: Sugar Town}");
    const read = readEdit(edit.file, header("C") + OLD, tagged + OLD, manifest);
    expect(read).toEqual({
      edit: { ...edit, changes: { artist: "Artist; Other", tags: "musical; folk", featuredIn: "Rebelové", originalSong: "Sugar Town" } }, warnings: [], headers: [],
    });
  });

  it("reports an unknown tag", () => {
    const tagged = header("C").replace("{key", "{tag: rock}\n{key");
    expect(readEdit(edit.file, header("C") + OLD, tagged + OLD, manifest).warnings).toEqual(["Unknown tag: rock"]);
  });

  it("reports an empty sheet", () => {
    expect(readEdit(edit.file, header("C") + OLD, header("C"), manifest).warnings).toHaveLength(1);
  });
});

describe("pushing sheets", () => {
  it("writes a new revision by the editor and keeps the owner and the old sheet", async () => {
    expect(await applyPush(db, await planPush(db, [edit]), "admin")).toBe(1);
    expect(await version()).toMatchObject({ chordpro: NEW, revision: 2, editedBy: "admin", userId: "owner", title: "Song" });
    const history = await db.select().from(schema.songRevision);
    expect(history.map((row) => row.content.chordpro)).toEqual([OLD, NEW]);
    expect((await db.select().from(schema.song))[0].updatedAt > past).toBe(true);
  });

  it("does nothing in a second run, except for what an interrupted one left out", async () => {
    await applyPush(db, await planPush(db, [edit]), "admin");
    await db.update(schema.song).set({ updatedAt: past });
    const plan = await planPush(db, [edit]);
    expect(plan).toMatchObject({ writes: [], skipped: [], done: [{ stale: true }] });
    expect(await applyPush(db, plan, "admin")).toBe(0);
    expect((await version()).revision).toBe(2);
    expect((await planPush(db, [edit])).done).toMatchObject([{ stale: false }]);
  });

  it("skips a sheet edited since the export, but not one with only a new tempo", async () => {
    await reviseVersion(db, await version(), { tempo: "120" }, "owner");
    expect((await planPush(db, [edit])).writes).toHaveLength(1);
    await reviseVersion(db, await version(), { chordpro: "[D]Edited" }, "owner");
    expect(await planPush(db, [edit])).toMatchObject({ writes: [], skipped: [{ reason: "edited in the DB since the export" }] });
  });

  it("writes artists and tags, and skips only edits of the same field", async () => {
    const tagged = { ...edit, changes: { artist: "Artist; Other", tags: "folk" } };
    await reviseVersion(db, await version(), { chordpro: "[D]Edited" }, "owner");
    expect(await applyPush(db, await planPush(db, [tagged]), "admin")).toBe(1);
    expect(await version()).toMatchObject({ artist: "Artist; Other", tags: "folk", chordpro: "[D]Edited", revision: 3 });
    expect((await planPush(db, [tagged])).done).toHaveLength(1);
    await reviseVersion(db, await version(), { tags: "musical" }, "owner");
    expect((await planPush(db, [tagged])).skipped).toHaveLength(1);
  });

  it("adds tags to a sheet whose words were pushed earlier", async () => {
    await applyPush(db, await planPush(db, [edit]), "admin");
    const tagged = { ...edit, changes: { chordpro: NEW, tags: "folk" } };
    expect(await applyPush(db, await planPush(db, [tagged]), "admin")).toBe(1);
    expect(await version()).toMatchObject({ chordpro: NEW, tags: "folk", revision: 3 });
  });

  it("stops if the sheet is edited after the plan was made", async () => {
    const plan = await planPush(db, [edit]);
    await reviseVersion(db, await version(), { chordpro: "[D]Edited" }, "owner");
    await expect(applyPush(db, plan, "admin")).rejects.toThrow(/could not be written/);
    expect((await version()).chordpro).toBe("[D]Edited");
  });

  it("skips missing and archived versions and reports open suggestions", async () => {
    await db.insert(schema.songVersion).values({ id: "p", songId: "song", parentId: "v", title: "Song", artist: "Artist", chordpro: "[D]Mine", userId: "owner" });
    const plan = await planPush(db, [edit, { ...edit, versionId: "gone" }]);
    expect(plan.suggestions).toEqual([edit.file]);
    expect(plan.skipped).toHaveLength(1);
    await reviseVersion(db, await version(), { status: "archived" }, "owner");
    expect((await planPush(db, [edit])).writes).toEqual([]);
  });
});
