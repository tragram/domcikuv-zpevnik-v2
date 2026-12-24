import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleApiResponse } from "src/lib/contracts/jsend";
import { route } from "./index";

const { getSession, handler } = vi.hoisted(() => ({
  getSession: vi.fn(async () => null),
  handler: vi.fn(async () => Response.json(null)),
}));

vi.mock("./auth", () => ({ auth: () => ({ api: { getSession }, handler }) }));
vi.mock("./durable-objects/SessionSync", () => ({ SessionSync: class {} }));
vi.mock("./helpers/song-helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./helpers/song-helpers")>()),
  retrieveSongs: async () => [],
  getSongbooks: async () => [],
}));
vi.mock("./helpers/snapshot-cache", () => ({
  cachedSnapshot: async ({ dataset }: { dataset: string }) => dataset === "catalog" ? `[{"id":"song"}]` : `[]`,
}));

beforeEach(() => { vi.clearAllMocks(); getSession.mockResolvedValue(null); });
afterEach(() => vi.restoreAllMocks());

it("serves public catalog reads without looking up the visitor's session", async () => {
  const env = { DB: {}, KV: { get: async () => null } };
  const init = { headers: { cookie: "better-auth.session_token=example" } };
  const full = await route.request("/api/songs", init, env);
  expect(full.status).toBe(200);
  expect(full.headers.get("content-type")).toContain("application/json");
  expect(await full.json()).toEqual({
    status: "success",
    data: { songs: [{ id: "song" }], songDBVersion: "v0:source-display", lastUpdateAt: expect.any(String), isIncremental: false },
  });
  expect((await route.request("/api/songs/incremental?songDBVersion=v0:source-display&lastUpdateAt=2026-01-01", init, env)).status).toBe(200);
  const stale = await route.request("/api/songs/incremental?songDBVersion=old&lastUpdateAt=2026-01-01", init, env);
  expect(((await stale.json()) as { data: unknown }).data).toMatchObject({ songs: [{ id: "song" }], isIncremental: false });
  expect((await route.request("/api/songs/songbooks", init, env)).status).toBe(200);
  expect(getSession).not.toHaveBeenCalled();
});

it("lets Better Auth handle its route directly and checks sessions for account data", async () => {
  const env = { DB: {} };
  expect((await route.request("/api/auth/get-session", undefined, env)).status).toBe(200);
  expect(handler).toHaveBeenCalledOnce();
  expect(getSession).not.toHaveBeenCalled();

  // Not an empty list: the app would save that over the person's songbook.
  expect((await route.request("/api/favorites", undefined, env)).status).toBe(401);
  expect(getSession).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ query: { disableRefresh: true } }));
});

it("never gives one account's data to an app that expects another", async () => {
  getSession.mockResolvedValue({ session: {}, user: { id: "viewer" } } as never);
  const env = { DB: d1() };
  for (const path of ["/api/favorites", "/api/editor/submissions"]) {
    const response = await route.request(`${path}?userId=someone-else`, undefined, env, ctx);
    await expect(handleApiResponse(response)).rejects.toMatchObject({ status: 409, code: "ACCOUNT_CHANGED" });
    expect((await route.request(`${path}?userId=viewer`, undefined, env, ctx)).status).toBe(200);
  }
});

// Like the real runtime, a failed background task doesn't affect the response.
const ctx = { waitUntil: (task: Promise<unknown>) => void task.catch(() => {}), passThroughOnException: () => {}, props: {} };
const signedIn = () =>
  getSession.mockResolvedValue({ session: {}, user: { id: "viewer" } } as never);
/** A D1 binding whose queries all find nothing, or all fail with `error`. */
const d1 = (error?: Error) => {
  const run = async () => { if (error) throw error; return []; };
  const statement = { bind: () => statement, raw: run, all: async () => ({ results: await run() }), run };
  return { prepare: () => statement };
};

it("reports expected errors with their own message and status", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  signedIn();
  const response = await route.request("/api/editor/missing", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "Song", artist: "Artist", chordpro: "[C]Lyrics" }),
  }, { DB: d1() }, ctx);
  await expect(handleApiResponse(response)).rejects.toMatchObject({ status: 404, message: "Song not found" });
});

it("names the invalid field when a profile is rejected", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  signedIn();
  const body = new FormData();
  body.set("name", "Name");
  body.set("nickname", "not valid!");
  const response = await route.request("/api/profile", { method: "PUT", body }, { DB: d1() }, ctx);
  await expect(handleApiResponse(response)).rejects.toMatchObject({
    status: 400, message: expect.stringMatching(/^nickname: Nickname can only contain/),
  });
});

it("keeps the details of unexpected errors in the log", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  signedIn();
  const response = await route.request("/api/favorites", undefined, { DB: d1(new Error("D1_ERROR: no such column secret")) }, ctx);
  await expect(handleApiResponse(response)).rejects.toMatchObject({ status: 500, message: "Internal server error" });
  expect(log).toHaveBeenCalled();
});

it("answers unknown addresses in the API's own format", async () => {
  const response = await route.request("/api/nothing-here", undefined, { DB: {} });
  await expect(handleApiResponse(response)).rejects.toMatchObject({ status: 404, message: "Unknown API address" });
});

it("notes the last login at most once a day", async () => {
  signedIn();
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort())
    sqlite.exec(readFileSync(`drizzle/${file}`, "utf8"));
  const now = Math.floor(Date.now() / 1000);
  sqlite.prepare("INSERT INTO user (id, name, email, email_verified, created_at, updated_at, last_login) VALUES ('viewer', 'V', 'v@example.test', 1, 0, 0, ?)")
    .run(now - 23 * 3600);
  const prepare = (sql: string, params: never[] = []) => {
    const query = (arrays: boolean) => {
      const statement = sqlite.prepare(sql);
      statement.setReturnArrays(arrays);
      return statement.all(...params);
    };
    return {
      bind: (...values: never[]) => prepare(sql, values),
      raw: async () => query(true),
      all: async () => ({ results: query(false) }),
      run: async () => ({ results: query(false) }),
    };
  };
  const lastLogin = async () => {
    const tasks: Promise<unknown>[] = [];
    const response = await route.request("/api/favorites", undefined, { DB: { prepare } },
      { ...ctx, waitUntil: (task: Promise<unknown>) => void tasks.push(task) });
    expect(response.status).toBe(200);
    await Promise.all(tasks);
    return sqlite.prepare("SELECT last_login FROM user").get()!.last_login as number;
  };

  expect(await lastLogin()).toBe(now - 23 * 3600);
  sqlite.prepare("UPDATE user SET last_login = ?").run(now - 25 * 3600);
  expect(await lastLogin()).toBeGreaterThanOrEqual(now);
  sqlite.close();
});
