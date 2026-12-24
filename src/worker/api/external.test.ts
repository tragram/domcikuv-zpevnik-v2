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
  CLOUDFLARE_R2_URL: "https://images.example.test",
  R2_BUCKET: { put: vi.fn() },
  ILLUSTRATION_QUEUE: { send: vi.fn() },
  KV: {
    get: async (key: string) => key === "illustration-default-models" ? null
      : { songs: ["1", "2"].map((id) => ({ id, data: { text: "[C]Some [G]text" } })) },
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

const importSong = async (role: Role, number = "1") => {
  const response = await request(role, "/external/import", {
    id: `zpevnik-skorepova/${number}`, title: `Song${number}`, artist: "Artist",
    // The same page cannot be imported twice for one song.
    url: `https://source.example.test/song/${crypto.randomUUID()}`, sourceId: "zpevnik-skorepova", thumbnailURL: PICTURE,
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { data: { songId: string } }).data.songId;
};
const currentPicture = (songId: string) =>
  sqlite.prepare("SELECT current_illustration_id AS id FROM song WHERE id = ?").get(songId)?.id;

it.each(["ordinary", "trusted"] as const)("imports the song but not its picture for %s users", async (role) => {
  expect(currentPicture(await importSong(role))).toBeNull();
  expect(fetched).not.toContain(PICTURE);
  expect(env.R2_BUCKET.put).not.toHaveBeenCalled();
});

it("lets admins import a picture for every song of a source", async () => {
  const first = currentPicture(await importSong("admin", "1"));
  const second = currentPicture(await importSong("admin", "2"));
  expect(first).toBeTruthy();
  expect(second).toBeTruthy();
  expect(second).not.toBe(first);
});

it("never replaces an existing picture on import", async () => {
  const songId = await importSong("admin");
  const picture = currentPicture(songId);
  for (const role of ["admin", "ordinary"] as const) {
    expect(await importSong(role)).toBe(songId);
    expect(currentPicture(songId)).toBe(picture);
  }
  expect(fetched.filter((url) => url === PICTURE)).toHaveLength(1);
});

it.each([["ordinary", 403], ["trusted", 202], ["admin", 202]] as const)(
  "answers %s users' generation requests with %i",
  async (role, status) => {
    const response = await request(role, "/illustrations/generate", { songId: "song", setAsActive: true });
    expect(response.status).toBe(status);
    expect(env.ILLUSTRATION_QUEUE.send).toHaveBeenCalledTimes(status === 202 ? 1 : 0);
  },
);
