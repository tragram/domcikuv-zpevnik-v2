import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as schema from "src/lib/db/schema";
import type { AppDatabase } from "src/lib/db/database";
import { createTestDb } from "../test-db";
import { trustedGenerateRoute } from "./admin/illustrations";
import { externalRoutes } from "./external";
import { adminOrTrustedMiddleware, buildApp } from "./utils";

const PICTURE = "https://source.example.test/picture.png";
let sqlite: DatabaseSync;
let db: AppDatabase;
let fetched: string[];
let sourceText: string;
const env = {
  ILLUSTRATION_QUEUE: { send: vi.fn() },
  KV: {
    get: async (key: string) => key === "illustration-default-models" ? null
      : { songs: [{ id: "1", data: { text: sourceText } }] },
  },
};

beforeEach(() => {
  vi.stubEnv("DEV", false);
  vi.clearAllMocks();
  fetched = [];
  sourceText = "[C]Some [G]text";
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    return new Response("<html></html>");
  });
  vi.stubGlobal("HTMLRewriter", class {
    on() { return this; }
    transform(response: Response) { return response; }
  });

  ({ sqlite, db } = createTestDb());
});

afterEach(() => {
  sqlite.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

type Role = "ordinary" | "trusted" | "admin";
const request = async (role: Role, path: string, body: unknown) => {
  await db.insert(schema.user).values({
    id: role, name: role, email: `${role}@example.test`, emailVerified: true,
    createdAt: new Date(), updatedAt: new Date(), lastLogin: new Date(),
    isTrusted: role === "trusted", isAdmin: role === "admin",
  }).onConflictDoNothing();
  return buildApp()
    .use(async (c, next) => {
      c.set("db", db);
      c.set("USER", { id: role } as never);
      return next();
    })
    .route("/external", externalRoutes)
    .route("/illustrations", buildApp().use(adminOrTrustedMiddleware).route("/", trustedGenerateRoute))
    .request(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }, env);
};

it.each(["ordinary", "trusted", "admin"] as const)("ignores a picture sent with %s users' imports", async (role) => {
  const response = await request(role, "/external/import", {
    id: "zpevnik-skorepova/1", title: "Song", artist: "Artist",
    url: "https://zpevnik.skorepova.info/song/song", sourceId: "zpevnik-skorepova", thumbnailURL: PICTURE,
  });
  expect(response.status).toBe(200);
  expect(fetched).toEqual(["https://zpevnik.skorepova.info/song/song"]);
  expect(sqlite.prepare("SELECT count(*) AS n FROM song").get()?.n).toBe(1);
  expect(sqlite.prepare("SELECT count(*) AS n FROM song_illustration").get()?.n).toBe(0);
});

it.each([
  "https://anything.example.test/song",
  "https://zpevnik.skorepova.info.example.test/song",
  "https://zpevnik.skorepova.info@example.test/song",
  "http://zpevnik.skorepova.info/song",
  "https://akordy.kytary.cz/song/other-source",
  "javascript:alert(1)",
  "not an address",
])("never fetches or imports from %s", async (url) => {
  const response = await request("admin", "/external/import", {
    id: "zpevnik-skorepova/1", title: "Song", artist: "Artist", url, sourceId: "zpevnik-skorepova",
  });
  expect(response.status).toBe(400);
  expect(fetched).toEqual([]);
  expect(sqlite.prepare("SELECT count(*) AS n FROM song").get()?.n).toBe(0);
});

it("tidies up the imported sheet and keeps the source's own text", async () => {
  sourceText = "1. Přišel d[C]omů,sedl [G]si\n\nR: |: [F]La la :|\n\nR: [F]Jiná\n\nR: [F]Jiná";
  const response = await request("ordinary", "/external/import", {
    id: "zpevnik-skorepova/1", title: "Song", artist: "Artist",
    url: "https://zpevnik.skorepova.info/song/song", sourceId: "zpevnik-skorepova",
  });
  expect(response.status).toBe(200);
  expect(sqlite.prepare("SELECT chordpro, language FROM song_version").get()).toEqual({
    chordpro: [
      "{start_of_verse}\nPřišel [C]domů, sedl [G]si\n{end_of_verse}",
      "{start_of_chorus}\n𝄆 [F]La la 𝄇\n{end_of_chorus}",
      "{start_of_chorus}\n[F]Jiná\n{end_of_chorus}",
      "{chorus}",
    ].join("\n\n"),
    language: "czech",
  });
  expect(sqlite.prepare("SELECT originalContent FROM song_import").get()?.originalContent).toBe(sourceText);
});

it.each([["ordinary", 403], ["trusted", 202], ["admin", 202]] as const)(
  "answers %s users' generation requests with %i",
  async (role, status) => {
    const response = await request(role, "/illustrations/generate", { songId: "song", setAsActive: true });
    expect(response.status).toBe(status);
    expect(env.ILLUSTRATION_QUEUE.send).toHaveBeenCalledTimes(status === 202 ? 1 : 0);
  },
);
