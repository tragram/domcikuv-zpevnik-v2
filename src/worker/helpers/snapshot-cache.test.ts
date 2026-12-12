import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "src/lib/db/schema";
import type { AppDatabase } from "src/lib/db/database";
import { songIllustrationFixture, versionHistoryFixture } from "./song-versions/history.test-fixture";
import { cachedSnapshot, SnapshotDataset } from "./snapshot-cache";

let sqlite: DatabaseSync;
let db: AppDatabase;

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(versionHistoryFixture);
  sqlite.exec(songIllustrationFixture);
  sqlite.exec(`
    CREATE TABLE song_submission (version_id TEXT PRIMARY KEY NOT NULL, submission_intent TEXT);
    INSERT INTO user (id, name, email, email_verified, created_at, updated_at, is_favorites_public, last_login) VALUES
      ('pub', 'Public', 'p@x', 1, 0, 0, 1, 0), ('priv', 'Private', 'q@x', 1, 0, 0, 0, 0);
    INSERT INTO song (id, created_at, updated_at) VALUES ('song', 0, 0);
    INSERT INTO favorites (id, user_id, song_id, added_at) VALUES (1, 'pub', 'song', 0);
  `);
  sqlite.exec(readFileSync("drizzle/0017_cache_watermarks.sql", "utf8"));
  db = drizzle(async (sql, params, method) => {
    const rows = sqlite.prepare(sql).all(...params).map(Object.values);
    return { rows: method === "get" ? rows[0]! : rows };
  }, { schema }) as unknown as AppDatabase;
});

afterEach(() => sqlite.close());

const version = (dataset: SnapshotDataset) =>
  (sqlite.prepare("SELECT version FROM cache_watermark WHERE name = ?").get(dataset) as { version: number }).version;

/** Which watermarks a raw write moved (and that they only ever grow). */
function bumped(sql: string) {
  const before = { catalog: version("catalog"), songbooks: version("songbooks") };
  sqlite.exec(sql);
  const after = { catalog: version("catalog"), songbooks: version("songbooks") };
  expect(after.catalog).toBeGreaterThanOrEqual(before.catalog);
  expect(after.songbooks).toBeGreaterThanOrEqual(before.songbooks);
  return (["catalog", "songbooks"] as const).filter((name) => after[name] !== before[name]);
}

describe("cache watermark triggers", () => {
  it("bump the catalog on every write that retrieveSongs reads", () => {
    expect(bumped("UPDATE song SET deleted = 1")).toEqual(["catalog"]);
    expect(bumped(`INSERT INTO song_import VALUES ('imp', 't', 'a', 'src', 'x', 'u', 0, 'pub')`)).toEqual(["catalog"]);
    expect(bumped(`INSERT INTO song_version (id, song_id, title, artist, user_id, created_at, updated_at, chordpro)
      VALUES ('v', 'song', 't', 'a', 'pub', 0, 0, '')`)).toEqual(["catalog"]);
    expect(bumped("UPDATE song_version SET status = 'published'")).toEqual(["catalog"]);
    expect(bumped(`INSERT INTO song_submission VALUES ('v', 'new-version')`)).toEqual(["catalog"]);
    expect(bumped(`INSERT INTO song_illustration VALUES ('ill', 'song', 'p', 'm', 'i', 't', 0, 0, 0)`)).toEqual(["catalog"]);
    expect(bumped("DELETE FROM song_illustration")).toEqual(["catalog"]);
  });

  it("bump songbooks only for changes visible in public songbooks", () => {
    expect(bumped(`INSERT INTO favorites (id, user_id, song_id, added_at) VALUES (2, 'priv', 'song', 0)`)).toEqual([]);
    expect(bumped("UPDATE favorites SET key_index = 3, capo = 2")).toEqual([]);
    expect(bumped("UPDATE user SET last_login = 99")).toEqual([]);
    expect(bumped("UPDATE user SET name = 'Renamed' WHERE id = 'priv'")).toEqual([]);
    expect(bumped(`INSERT INTO favorites (id, user_id, song_id, added_at) VALUES (3, 'pub', 'song', 0)`)).toEqual(["songbooks"]);
    expect(bumped("DELETE FROM favorites WHERE id = 3")).toEqual(["songbooks"]);
    expect(bumped("UPDATE user SET nickname = 'Pubby' WHERE id = 'pub'")).toEqual(["songbooks"]);
    expect(bumped("UPDATE user SET is_favorites_public = 1 WHERE id = 'priv'")).toEqual(["songbooks"]);
    expect(bumped("UPDATE user SET is_favorites_public = 0 WHERE id = 'pub'")).toEqual(["songbooks"]);
    expect(bumped("DELETE FROM favorites WHERE user_id = 'priv'; DELETE FROM user WHERE id = 'priv'")).toEqual(["songbooks"]);
  });

  it("restarts above versions from earlier moments if the row is lost", () => {
    const yesterday = version("catalog") - 24 * 60 * 60 * 1000;
    sqlite.exec(`UPDATE cache_watermark SET version = ${yesterday + 50}`); // a burst of 50 writes
    sqlite.exec("DELETE FROM cache_watermark; UPDATE song SET deleted = 0");
    expect(version("catalog")).toBeGreaterThan(yesterday + 50);
  });
});

describe("cachedSnapshot", () => {
  let store: Map<string, string>;
  const kv = {
    get: async (key: string) => store.get(key) ?? null,
    put: async (key: string, value: string) => void store.set(key, value),
  } as unknown as Pick<KVNamespace, "get" | "put">;
  let builds: number;
  const build = vi.fn(async () => ({ build: ++builds }));
  const load = (dataset: SnapshotDataset = "catalog", variant?: string) =>
    cachedSnapshot({ kv, db, dataset, variant, build }).then((json) => JSON.parse(json).build);

  beforeEach(() => {
    store = new Map();
    builds = 0;
  });

  it("rebuilds only when its own watermark or variant changes", async () => {
    expect(await load()).toBe(1);
    expect(await load()).toBe(1);
    sqlite.exec(`INSERT INTO favorites (id, user_id, song_id, added_at) VALUES (4, 'pub', 'song', 0)`);
    expect(await load()).toBe(1);
    sqlite.exec("UPDATE song SET deleted = 1");
    expect(await load()).toBe(2);
    expect(await load("catalog", "reset")).toBe(3);
    expect(await load()).toBe(2);
    expect(await load("songbooks")).toBe(4);
  });

  it("serves uncached data when the watermark table is missing", async () => {
    sqlite.exec("DROP TABLE cache_watermark");
    expect(await load()).toBe(1);
    expect(await load()).toBe(2);
    expect(store.size).toBe(0);
  });
});
