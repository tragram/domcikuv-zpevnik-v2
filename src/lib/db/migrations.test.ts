import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// The database is built by replaying drizzle/*.sql (wrangler applies them by
// filename), so every migration must exist, be committed and be journaled.
const sqlFiles = readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort();
const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as {
  entries: { idx: number; tag: string }[];
};

it("journals exactly the migration files on disk", () => {
  // In CI a migration that was never committed is missing here.
  expect(journal.entries.map((e) => `${e.tag}.sql`).sort()).toEqual(sqlFiles);
  for (const { idx, tag } of journal.entries) expect(Number(tag.slice(0, 4))).toBe(idx);
});

it("never lets .gitignore swallow a migration", () => {
  // Locally the file exists, so catch the ignore rule itself.
  const ignored = (() => {
    try {
      return execFileSync("git", ["check-ignore", ...sqlFiles.map((f) => `drizzle/${f}`)], { encoding: "utf8" });
    } catch (error) {
      if ((error as { status?: number }).status === 1) return ""; // nothing ignored
      throw error;
    }
  })();
  expect(ignored.trim().split("\n").filter(Boolean)).toEqual([]);
});
