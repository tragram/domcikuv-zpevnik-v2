import { eq } from "drizzle-orm";
import { cacheWatermark } from "src/lib/db/schema";
import type { AppDatabase } from "src/lib/db/database";

// Public datasets that every visitor loads but that change rarely. Rebuilding
// them costs hundreds to thousands of D1 rows read; their watermark is a
// single-row read. Triggers bump the watermark in the same transaction as each
// write the dataset depends on (drizzle/0017_cache_watermarks.sql), so a KV key
// built from it is immutable: any change produces a new key.
export type SnapshotDataset = "catalog" | "songbooks";

// Old keys are never read again; expiring them keeps KV storage bounded.
const SNAPSHOT_TTL_SECONDS = 7 * 24 * 60 * 60;

type SnapshotStore = Pick<KVNamespace, "get" | "put">;

export async function snapshotVersion(db: AppDatabase, dataset: SnapshotDataset) {
  const row = await db
    .select({ version: cacheWatermark.version })
    .from(cacheWatermark)
    .where(eq(cacheWatermark.name, dataset))
    .get();
  return row?.version ?? 0;
}

/**
 * The dataset serialized by `build`, from KV while its watermark is unchanged.
 * `variant` separates snapshots that also depend on non-DB state.
 */
export async function cachedSnapshot({
  kv,
  db,
  dataset,
  variant = "",
  build,
  waitUntil,
}: {
  kv: SnapshotStore;
  db: AppDatabase;
  dataset: SnapshotDataset;
  variant?: string;
  build: () => Promise<unknown>;
  waitUntil?: (promise: Promise<unknown>) => void;
}): Promise<string> {
  // Read before building: a write landing mid-build bumps the version, so a
  // snapshot that includes it is stored under a key nobody requests anymore.
  let version: number;
  try {
    version = await snapshotVersion(db, dataset);
  } catch (error) {
    // E.g. deployed before the watermark migration: serve uncached, never stale.
    console.warn(`Snapshot watermark unavailable: ${dataset}`, error);
    return JSON.stringify(await build());
  }
  const key = `snapshot:${dataset}:${variant}:${version}`;
  const cached = await kv.get(key).catch((error) => {
    console.warn(`Snapshot read failed: ${key}`, error);
    return null;
  });
  if (cached !== null) return cached;

  const json = JSON.stringify(await build());
  const store = kv
    .put(key, json, { expirationTtl: SNAPSHOT_TTL_SECONDS })
    .catch((error) => console.warn(`Snapshot write failed: ${key}`, error));
  if (waitUntil) waitUntil(store);
  else await store;
  return json;
}
