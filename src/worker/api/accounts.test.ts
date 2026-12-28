import type { DatabaseSync } from "node:sqlite";
import { HTTPException } from "hono/http-exception";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as schema from "src/lib/db/schema";
import type { AppDatabase } from "src/lib/db/database";
import { createTestDb } from "../test-db";
import adminApp from "./admin/admin";
import profileApp from "./userProfile";
import { buildApp } from "./utils";

let sqlite: DatabaseSync;
let db: AppDatabase;
const put = vi.fn();
const env = { R2_BUCKET: { put }, CLOUDFLARE_R2_URL: "https://files.example.test" };

beforeEach(async () => {
  vi.stubEnv("DEV", false);
  put.mockClear();
  ({ sqlite, db } = createTestDb());
  await addUser("administrator", { name: "Zoe", isAdmin: true, nickname: "zoe" });
});
afterEach(() => {
  sqlite.close();
  vi.unstubAllEnvs();
});

const addUser = (id: string, values: Partial<typeof schema.user.$inferInsert> = {}) =>
  db.insert(schema.user).values({
    id, name: id, email: `${id}@example.test`, emailVerified: true,
    createdAt: new Date(0), updatedAt: new Date(0), lastLogin: new Date(0), ...values,
  });
const request = (userId: string, path: string, init?: RequestInit) =>
  buildApp()
    .use(async (c, next) => {
      c.set("db", db);
      c.set("USER", { id: userId } as never);
      return next();
    })
    .route("/admin", adminApp)
    .route("/profile", profileApp)
    .onError((error, c) => c.text(error.message, error instanceof HTTPException ? error.status : 500))
    .request(path, init, env);

it("lets only admins into the administration", async () => {
  await addUser("trusted-user", { isTrusted: true });
  expect((await request("administrator", "/admin/users")).status).toBe(200);
  expect((await request("trusted-user", "/admin/users")).status).toBe(403);
  expect((await request("deleted-user", "/admin/users")).status).toBe(404);
});
