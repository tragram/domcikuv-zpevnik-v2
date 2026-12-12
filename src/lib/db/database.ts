import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "./schema";

/** The Drizzle client type used by the worker, its helpers and the scripts. */
export type AppDatabase = DrizzleD1Database<typeof schema>;
