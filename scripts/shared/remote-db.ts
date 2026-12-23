/**
 * Remote D1 connection for one-off scripts, over the Cloudflare HTTP API
 * (same approach as scripts/sync.ts). Handles both reads and writes.
 *
 * Env is read from .dev.vars: CF_ACCOUNT_ID (or CLOUDFLARE_ACCOUNT_ID),
 * CF_DATABASE_ID, CF_API_TOKEN (needs D1 write for any update scripts).
 */
import { drizzle } from "drizzle-orm/sqlite-proxy";
import * as schema from "../../src/lib/db/schema";

import { requireEnv } from "./env";

export { requireEnv };

const CF_ACCOUNT_ID = requireEnv("CF_ACCOUNT_ID", "CLOUDFLARE_ACCOUNT_ID");
const CF_DATABASE_ID = requireEnv("CF_DATABASE_ID");
const CF_API_TOKEN = requireEnv("CF_API_TOKEN");

export const db = drizzle(
  async (sql, params, method) => {
    // The /raw endpoint returns rows as positional arrays. /query returns objects
    // keyed by column name, which silently drops duplicate names in joins (e.g.
    // song.id + song_version.id) and shifts every later column.
    const url = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/d1/database/${CF_DATABASE_ID}/raw`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${CF_API_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sql, params }),
    });
    if (!response.ok) {
      throw new Error(`D1 query failed: ${response.status} - ${await response.text()}`);
    }
    const data = (await response.json()) as {
      success: boolean;
      errors?: { message: string }[];
      result: { success: boolean; results?: { columns: string[]; rows: unknown[][] } }[];
    };
    if (!data.success || !data.result?.[0]?.success) {
      throw new Error(`D1 query failed: ${JSON.stringify(data.errors ?? [])}`);
    }
    const rows = data.result[0]?.results?.rows ?? [];
    return { rows: method === "get" ? rows[0]! : rows };
  },
  { schema },
);

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
