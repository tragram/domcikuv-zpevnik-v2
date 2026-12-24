import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { afterEach, beforeEach, expect, it } from "vitest";
import * as schema from "src/lib/db/schema";
import type { AppDatabase } from "src/lib/db/database";
import { auth } from "./auth";

const BASE = "https://songs.example.test";
let sqlite: DatabaseSync;
let instance: ReturnType<typeof auth>;

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort())
    sqlite.exec(readFileSync(`drizzle/${file}`, "utf8"));
  const db = drizzle(async (sql, params, method) => {
    const statement = sqlite.prepare(sql);
    statement.setReturnArrays(true);
    const rows = statement.all(...params) as unknown as unknown[][];
    return { rows: method === "get" ? rows[0]! : rows };
  }, { schema }) as unknown as AppDatabase;
  instance = auth({
    VITE_BASE_URL: BASE,
    PROD_BASE_URL: BASE,
    BETTER_AUTH_SECRET: "0123456789abcdef0123456789abcdef",
    GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "x",
    GITHUB_CLIENT_ID: "x", GITHUB_CLIENT_SECRET: "x",
  } as unknown as Env, db);
});

afterEach(() => sqlite.close());

const post = (path: string, body: unknown, cookie = "") =>
  instance.handler(new Request(`${BASE}/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE, cookie },
    body: JSON.stringify(body),
  }));

const signUp = (extra: object = {}) =>
  post("sign-up/email", { name: "Reader", email: "reader@example.test", password: "longpassword1", ...extra });

const cookieOf = (response: Response) =>
  response.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

const row = () =>
  ({ ...sqlite.prepare("SELECT name, nickname, is_admin, is_trusted, is_favorites_public FROM user").get() });

const ordinary = { name: "Reader", nickname: null, is_admin: 0, is_trusted: 0, is_favorites_public: 0 };

it("does not let a sign-up choose its own roles", async () => {
  expect((await signUp({ isAdmin: true, isTrusted: true, isFavoritesPublic: true })).status).toBe(200);
  expect(row()).toEqual(ordinary);
});

it.each([{ isAdmin: true }, { isTrusted: true }, { isFavoritesPublic: true }, { nickname: "Not / valid" }])(
  "rejects update-user with %o",
  async (change) => {
    const cookie = cookieOf(await signUp());
    expect((await post("update-user", change, cookie)).status).toBe(400);
    expect(row()).toEqual(ordinary);

    // The endpoint itself still works for ordinary fields.
    expect((await post("update-user", { name: "Renamed" }, cookie)).status).toBe(200);
    expect(row()).toEqual({ ...ordinary, name: "Renamed" });
  },
);

it("keeps people logged in for 90 days, counted from their last visit", async () => {
  const cookieDays = (response: Response) =>
    Number(/Max-Age=(\d+)/.exec(response.headers.getSetCookie().join())?.[1]) / (24 * 60 * 60);
  const signedUp = await signUp();
  expect(cookieDays(signedUp)).toBeCloseTo(90, 2);
  const cookie = cookieOf(signedUp);
  sqlite.exec("UPDATE session SET expires_at = unixepoch() + 60 * 60 * 24 * 30");

  // The check on every API request can't send a cookie, so it must leave the
  // renewal to the app's own request. Otherwise the browser's cookie runs out.
  const { getSession } = instance.api;
  const session = await getSession({ headers: new Headers({ cookie }), query: { disableRefresh: true } });
  expect(session?.user.name).toBe("Reader");
  const visit = await instance.handler(new Request(`${BASE}/api/auth/get-session`, { headers: { cookie } }));
  expect(cookieDays(visit)).toBeCloseTo(90, 2);
});
