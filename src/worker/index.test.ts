import { beforeEach, expect, it, vi } from "vitest";
import { route } from "./index";

const { getSession, handler } = vi.hoisted(() => ({
  getSession: vi.fn(async () => null),
  handler: vi.fn(async () => Response.json(null)),
}));

vi.mock("../lib/auth/server", () => ({ auth: () => ({ api: { getSession }, handler }) }));
vi.mock("./durable-objects/SessionSync", () => ({ SessionSync: class {} }));
vi.mock("./helpers/song-helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./helpers/song-helpers")>()),
  retrieveSongs: async () => [],
  getSongbooks: async () => [],
}));
vi.mock("./helpers/snapshot-cache", () => ({
  cachedSnapshot: async ({ dataset }: { dataset: string }) => dataset === "catalog" ? `[{"id":"song"}]` : `[]`,
}));

beforeEach(() => vi.clearAllMocks());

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

  expect((await route.request("/api/favorites", undefined, env)).status).toBe(200);
  expect(getSession).toHaveBeenCalledOnce();
});
