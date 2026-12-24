import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as schema from "src/lib/db/schema";
import type { AppDatabase } from "src/lib/db/database";
import type { SongbookChangeApi } from "src/lib/contracts/songbook";
import { applySongbookChanges, getOwnSongbookEntries, setSongbookEntry } from "./favorite-helpers";

const migrations = readdirSync("drizzle").filter((file) => file.endsWith(".sql")).sort();
let sqlite: DatabaseSync;
let db: AppDatabase;

function open(files = migrations) {
  sqlite = new DatabaseSync(":memory:");
  for (const file of files) sqlite.exec(readFileSync(`drizzle/${file}`, "utf8"));
  const run = (sql: string, params: unknown[], method: string) => {
    const statement = sqlite.prepare(sql);
    statement.setReturnArrays(true);
    const rows = statement.all(...params as never[]) as unknown as unknown[][];
    return { rows: method === "get" ? rows[0]! : rows };
  };
  db = drizzle(
    async (sql, params, method) => run(sql, params, method),
    async (queries) => queries.map(({ sql, params, method }) => run(sql, params, method)),
    { schema },
  ) as unknown as AppDatabase;
  sqlite.exec(`
    INSERT INTO user (id, name, email, email_verified, created_at, updated_at, last_login) VALUES
      ('u', 'U', 'u@example.test', 1, 0, 0, 0), ('other', 'O', 'o@example.test', 1, 0, 0, 0);
    INSERT INTO song (id, created_at, updated_at, deleted) VALUES ('a', 0, 0, 0), ('b', 0, 0, 0), ('deleted', 0, 0, 1);
    INSERT INTO song_version (id, song_id, user_id, title, artist, chordpro, status, created_at, updated_at) VALUES
      ('a1', 'a', 'u', 'A', 'X', 'x', 'published', 0, 0), ('a2', 'a', 'u', 'A', 'X', 'x', 'published', 0, 0),
      ('gone', 'a', 'u', 'A', 'X', 'x', 'deleted', 0, 0), ('b1', 'b', 'u', 'B', 'X', 'x', 'published', 0, 0);
    UPDATE song SET current_version_id = id || '1' WHERE deleted = 0;`);
}

const MINUTE = 60_000;
const send = (login: string, ...changes: (Partial<SongbookChangeApi> & Pick<SongbookChangeApi, "kind">)[]) =>
  applySongbookChanges(db, "u", changes.map((change) => ({ songId: "a", changedAgo: 0, ...change })), login);
const entries = async () => (await getOwnSongbookEntries(db, "u")).map(({ songId, keyIndex, capo, pinnedVersionId }) =>
  [songId, keyIndex, capo, pinnedVersionId]);

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01") }); open(); });
afterEach(() => { sqlite.close(); vi.useRealTimers(); });

it("adds, edits and removes, and changes only what an edit names", async () => {
  expect(await send("phone", { kind: "add", keyIndex: 3, capo: 2, pinnedVersionId: "a1" })).toEqual([]);
  await send("phone", { kind: "edit", keyIndex: 5 });
  expect(await entries()).toEqual([["a", 5, 2, "a1"]]);
  await send("phone", { kind: "add", capo: 1 });
  expect(await entries()).toEqual([["a", null, 1, null]]);
  await send("phone", { kind: "remove" }, { kind: "add", songId: "b", pinnedVersionId: "b1" });
  expect(await entries()).toEqual([["b", null, null, "b1"]]);
});

it("keeps the latest change, whichever device uploads first", async () => {
  await send("phone", { kind: "add", keyIndex: 1, changedAgo: 60 * MINUTE });
  await send("laptop", { kind: "edit", keyIndex: 2, changedAgo: 5 * MINUTE });
  // Made before the laptop's change, uploaded after it.
  await send("phone-after-new-login", { kind: "edit", keyIndex: 3, changedAgo: 10 * MINUTE });
  await send("tablet", { kind: "remove", changedAgo: 10 * MINUTE });
  await send("tablet", { kind: "add", keyIndex: 4, changedAgo: 10 * MINUTE });
  expect(await entries()).toEqual([["a", 2, null, null]]);
  await send("tablet", { kind: "remove", changedAgo: MINUTE });
  expect(await entries()).toEqual([]);
});

it("doesn't bring back a removed song by changing its key", async () => {
  await send("phone", { kind: "add" });
  await send("laptop", { kind: "remove" });
  expect(await send("phone", { kind: "edit", keyIndex: 3 })).toEqual([]);
  expect(await entries()).toEqual([]);
});

it("applies a quick second change even if the first request was slow", async () => {
  // Made 3 s apart, but the first request took 10 s to arrive: it seems newer.
  await send("phone", { kind: "add", keyIndex: 1 });
  await send("phone", { kind: "edit", keyIndex: 2, changedAgo: 7_000 });
  expect(await entries()).toEqual([["a", 2, null, null]]);
  // The entry keeps the later time, so an older change from elsewhere still loses.
  await send("laptop", { kind: "edit", keyIndex: 9, changedAgo: 5_000 });
  expect(await entries()).toEqual([["a", 2, null, null]]);
});

it("sending the same changes twice does no harm", async () => {
  const changes = [{ kind: "add" as const, keyIndex: 1 }, { kind: "remove" as const, songId: "b" }];
  await send("phone", ...changes);
  await send("phone", ...changes);
  expect(await entries()).toEqual([["a", 1, null, null]]);
});

it("ignores clocks that claim a change in the future", async () => {
  await send("phone", { kind: "add", keyIndex: 1, changedAgo: -60 * MINUTE });
  vi.setSystemTime(Date.now() + 1);
  await send("laptop", { kind: "edit", keyIndex: 2 });
  expect(await entries()).toEqual([["a", 2, null, null]]);
});

it("reports songs and versions that don't exist, and saves the rest", async () => {
  expect(await send("phone",
    { kind: "add", songId: "deleted" }, { kind: "add", songId: "unknown" },
    { kind: "add", pinnedVersionId: "gone" }, { kind: "add", songId: "b", pinnedVersionId: "b1" },
    { kind: "remove", songId: "unknown" },
  )).toEqual(["deleted", "unknown", "a"]);
  expect(await send("phone", { kind: "edit", songId: "b", pinnedVersionId: "a1" })).toEqual(["b"]);
  expect(await entries()).toEqual([["b", null, null, "b1"]]);
  expect(await applySongbookChanges(db, "u", [], "phone")).toEqual([]);
});

it("counts changes made by the server itself as made right now", async () => {
  await setSongbookEntry(db, "u", "a", { pinnedVersionId: "a2" });
  await setSongbookEntry(db, "u", "a", {});
  await setSongbookEntry(db, "u", "a", { capo: 4 });
  expect(await entries()).toEqual([["a", null, 4, "a2"]]);
  await send("phone", { kind: "edit", pinnedVersionId: "a1", changedAgo: MINUTE });
  expect(await entries()).toEqual([["a", null, 4, "a2"]]);
});

it("merges entries that existed twice, keeping the one the app used", () => {
  sqlite.close();
  const last = migrations.findIndex((file) => file.startsWith("0019"));
  open(migrations.slice(0, last));
  sqlite.exec(`INSERT INTO favorites (id, user_id, song_id, added_at, capo) VALUES
    (1, 'u', 'a', 0, 3), (2, 'u', 'a', 0, NULL), (3, 'u', 'b', 0, NULL), (4, 'other', 'a', 0, 5), (5, 'u', 'a', 0, NULL)`);
  sqlite.exec(readFileSync(`drizzle/${migrations[last]}`, "utf8"));
  expect(sqlite.prepare("SELECT id, capo, changed_at FROM favorites ORDER BY id").all().map((row) => ({ ...row }))).toEqual([
    { id: 1, capo: 3, changed_at: 0 }, { id: 3, capo: null, changed_at: 0 }, { id: 4, capo: 5, changed_at: 0 },
  ]);
  expect(() => sqlite.exec("INSERT INTO favorites (user_id, song_id, added_at) VALUES ('u', 'a', 0)")).toThrow(/UNIQUE/);
});
