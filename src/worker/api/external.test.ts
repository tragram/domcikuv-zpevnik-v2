import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as schema from "src/lib/db/schema";
import type { AppDatabase } from "src/lib/db/database";
import { adminOrTrustedMiddleware } from "./admin/admin";
import { trustedGenerateRoute } from "./admin/illustrations";
import { externalRoutes } from "./external";
import { buildApp } from "./utils";

const PICTURE = "https://source.example.test/picture.png";
let sqlite: DatabaseSync;
let db: AppDatabase;
let fetched: string[];
const env = {
  ILLUSTRATION_QUEUE: { send: vi.fn() },
  KV: {
    get: async (key: string) => key === "illustration-default-models" ? null
      : { songs: [{ id: "1", data: { text: "[C]Some [G]text" } }] },
  },
};

beforeEach(() => {
  vi.stubEnv("DEV", false);
  vi.clearAllMocks();
  fetched = [];
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    return new Response("<html></html>");
  });
  vi.stubGlobal("HTMLRewriter", class {
    on() { return this; }
    transform(response: Response) { return response; }
  });

  sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort())
    sqlite.exec(readFileSync(`drizzle/${file}`, "utf8"));
  const proxy = drizzle(async (sql, params, method) => {
    const statement = sqlite.prepare(sql);
    statement.setReturnArrays(true);
    const rows = statement.all(...params) as unknown as unknown[][];
    return { rows: method === "get" ? rows[0]! : rows };
  }, { schema });
  db = Object.assign(proxy, {
    batch: async (queries: { toSQL(): { sql: string; params: (string | number | null)[] } }[]) => {
      for (const query of queries) {
        const { sql, params } = query.toSQL();
        sqlite.prepare(sql).run(...params);
      }
      return [];
    },
  }) as unknown as AppDatabase;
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

it.each([["ordinary", 403], ["trusted", 202], ["admin", 202]] as const)(
  "answers %s users' generation requests with %i",
  async (role, status) => {
    const response = await request(role, "/illustrations/generate", { songId: "song", setAsActive: true });
    expect(response.status).toBe(status);
    expect(env.ILLUSTRATION_QUEUE.send).toHaveBeenCalledTimes(status === 202 ? 1 : 0);
  },
);
