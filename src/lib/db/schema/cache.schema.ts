import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// One row per cached public dataset ("catalog", "songbooks"). Triggers bump
// `version` in the same transaction as every write the dataset depends on
// (see the cache_watermarks migration), so the worker can key KV snapshots on
// it with a single-row read. Derived state: safe to drop, never backed up.
export const cacheWatermark = sqliteTable("cache_watermark", {
  name: text("name").primaryKey(),
  version: integer("version").notNull(),
});
