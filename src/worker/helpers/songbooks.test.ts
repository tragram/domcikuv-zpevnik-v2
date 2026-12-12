import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { afterEach, beforeEach, expect, it } from "vitest";
import * as schema from "src/lib/db/schema";
import type { AppDatabase } from "src/lib/db/database";
import { getSongbooks } from "./song-helpers";

let sqlite: DatabaseSync;
let db: AppDatabase;

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE user (id TEXT PRIMARY KEY, name TEXT, nickname TEXT, image TEXT, is_favorites_public INTEGER);
    CREATE TABLE favorites (id INTEGER PRIMARY KEY, user_id TEXT, song_id TEXT);
    INSERT INTO user VALUES
      ('zed', 'Zed', NULL, 'z.png', 1),
      ('ann', 'Ann', 'Annie', NULL, 1),
      ('private', 'Bob', NULL, NULL, 0);
    INSERT INTO favorites VALUES
      (1, 'zed', 'z1'), (2, 'ann', 'a2'), (3, 'private', 'p1'), (4, 'zed', 'z2'), (5, 'ann', 'a1');
  `);
  db = drizzle(async (sql, params, method) => {
    // Array rows like D1's driver: the query selects both user.id and favorites.id.
    const statement = sqlite.prepare(sql);
    statement.setReturnArrays(true);
    const rows = statement.all(...params) as unknown as unknown[][];
    return { rows: method === "get" ? rows[0]! : rows };
  }, { schema }) as unknown as AppDatabase;
});

afterEach(() => sqlite.close());

it("lists public songbooks by owner name, songs in the order they were added", async () => {
  expect(await getSongbooks(db)).toEqual([
    { user: "ann", image: "", name: "Annie", nickname: "Annie", songIds: ["a2", "a1"] },
    { user: "zed", image: "z.png", name: "Zed", nickname: null, songIds: ["z1", "z2"] },
  ]);
});
