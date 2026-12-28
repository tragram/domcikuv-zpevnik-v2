import type { DatabaseSync } from "node:sqlite";
import { HTTPException } from "hono/http-exception";
import { afterEach, beforeEach, expect, it } from "vitest";
import * as schema from "src/lib/db/schema";
import type { AppDatabase } from "src/lib/db/database";
import { createTestDb } from "../test-db";
import editorApp from "./editor";
import { buildApp } from "./utils";

let sqlite: DatabaseSync;
let db: AppDatabase;
beforeEach(async () => {
  ({ sqlite, db } = createTestDb());
  for (const id of ["ordinary", "trusted", "admin"]) {
    await db.insert(schema.user).values({
      id, name: id, email: `${id}@example.test`, emailVerified: true, createdAt: new Date(), updatedAt: new Date(),
      lastLogin: new Date(), isTrusted: id === "trusted", isAdmin: id === "admin",
    });
  }
});
afterEach(() => sqlite.close());

const submit = (userId: string, extra: object = {}) =>
  buildApp()
    .use(async (c, next) => {
      c.set("db", db);
      c.set("USER", { id: userId } as never);
      return next();
    })
    .route("/", editorApp)
    .onError((error, c) => c.text(error.message, error instanceof HTTPException ? error.status : 500))
    .request("/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Song", artist: "Artist", chordpro: "[C]Text", ...extra }),
    });
const value = (sql: string) => Object.values(sqlite.prepare(sql).get()!)[0];

it.each([
  { extra: { addToFavorites: true }, favorites: 1 },
  { extra: { addToFavorites: false }, favorites: 0 },
  { extra: {}, favorites: 1 }, // older versions of the app
])("adds a new song to the author's songbook only if they want it: $extra", async ({ extra, favorites }) => {
  expect((await submit("ordinary", extra)).status).toBe(200);
  expect(value("SELECT count(*) FROM song_version")).toBe(1);
  expect(value("SELECT count(*) FROM favorites")).toBe(favorites);
});

it("lets only an admin bring a deleted song back by creating it again", async () => {
  await submit("admin");
  sqlite.exec("UPDATE song SET deleted = 1");
  for (const userId of ["ordinary", "trusted"]) {
    const response = await submit(userId);
    expect(response.status).toBe(409);
    expect(await response.text()).toContain("This song was deleted");
  }
  expect(value("SELECT deleted FROM song")).toBe(1);

  expect((await submit("admin", { chordpro: "[G]New text" })).status).toBe(200);
  expect(value("SELECT deleted FROM song")).toBe(0);
  expect(value("SELECT chordpro FROM song_version WHERE id = (SELECT current_version_id FROM song)")).toBe("[G]New text");
  expect(value("SELECT count(*) FROM song_version")).toBe(2);
});

it("leaves the deleted song as it was if the new version can't be saved", async () => {
  await submit("admin");
  sqlite.exec("PRAGMA foreign_keys = OFF; UPDATE song SET deleted = 1, current_illustration_id = 'picture'");
  expect((await submit("admin", { baseVersionId: "unknown" })).status).toBe(404);
  expect(value("SELECT deleted FROM song")).toBe(1);
  expect(value("SELECT current_illustration_id FROM song")).toBe("picture");
});
