import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import * as schema from "src/lib/db/schema";
import type { AppDatabase } from "src/lib/db/database";

/** For tests: an empty in-memory database with all migrations applied. */
export function createTestDb() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort())
    sqlite.exec(readFileSync(`drizzle/${file}`, "utf8"));
  const proxy = drizzle(async (sql, params, method) => {
    const statement = sqlite.prepare(sql);
    statement.setReturnArrays(true);
    const rows = statement.all(...params) as unknown as unknown[][];
    return { rows: method === "get" ? rows[0]! : rows };
  }, { schema });
  const db = Object.assign(proxy, {
    batch: async (queries: { toSQL(): { sql: string; params: (string | number | null)[] } }[]) => {
      for (const query of queries) {
        const { sql, params } = query.toSQL();
        sqlite.prepare(sql).run(...params);
      }
      return [];
    },
  }) as unknown as AppDatabase;
  return { sqlite, db };
}
