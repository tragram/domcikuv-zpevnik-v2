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
const json = (method: string, body: unknown): RequestInit =>
  ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

it("lets only admins into the administration", async () => {
  await addUser("trusted-user", { isTrusted: true });
  expect((await request("administrator", "/admin/users")).status).toBe(200);
  expect((await request("trusted-user", "/admin/users")).status).toBe(403);
  expect((await request("deleted-user", "/admin/users")).status).toBe(404);
});

it("sorts users across all pages", async () => {
  for (const [index, name] of ["eva", "Adam", "Cyril", "bara"].entries())
    await addUser(`user-number-${index}`, { name, lastLogin: new Date(index * 1000) });
  const names = async (query: string) => {
    const response = await request("administrator", `/admin/users?limit=2&${query}`);
    const body = await response.json() as { data: { users: { name: string }[] } };
    return body.data.users.map((user) => user.name);
  };
  expect(await names("sort=name&order=asc")).toEqual(["Adam", "bara"]);
  expect(await names("sort=name&order=asc&offset=2")).toEqual(["Cyril", "eva"]);
  expect(await names("sort=lastLogin&order=desc")).toEqual(["bara", "Cyril"]);
  expect((await request("administrator", "/admin/users?sort=password")).status).toBe(400);
});

it("holds nicknames set by admins to the same rules as everyone's", async () => {
  await addUser("reader-user");
  const set = (nickname: string) => request("administrator", "/admin/users/reader-user", json("PATCH", { nickname }));
  const saved = () => sqlite.prepare("SELECT nickname FROM user WHERE id = 'reader-user'").get()?.nickname;
  expect((await set("not / valid")).status).toBe(400);
  expect((await set("x".repeat(31))).status).toBe(400);
  expect((await set("zoe")).status).toBe(409);
  expect(saved()).toBeNull();
  expect((await set(" Žluťoučký ")).status).toBe(200);
  expect(saved()).toBe("Žluťoučký");
  expect((await set("Žluťoučký")).status).toBe(200);
  expect((await set("  ")).status).toBe(200);
  expect(saved()).toBeNull();
});

it("accepts only pictures without scripts as avatars", async () => {
  const upload = (type: string, name: string) => {
    const body = new FormData();
    body.set("name", "Zoe");
    body.set("nickname", "zoe");
    body.set("isFavoritesPublic", "false");
    body.set("avatarFile", new File(["data"], name, { type }));
    return request("administrator", "/profile", { method: "PUT", body });
  };
  expect((await upload("image/svg+xml", "picture.svg")).status).toBe(400);
  expect(put).not.toHaveBeenCalled();
  expect((await upload("image/png", "picture.svg")).status).toBe(200);
  expect(put).toHaveBeenCalledExactlyOnceWith(
    expect.stringMatching(/^avatars\/.*\.png$/), expect.anything(), { httpMetadata: { contentType: "image/png" } });
});
