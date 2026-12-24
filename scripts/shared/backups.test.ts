import { expect, it } from "vitest";
import { backupDate, backupKey, backupsToPrune } from "./backups";

const key = (iso: string) => backupKey(new Date(iso));

it("reads a backup's date back from its name", () => {
  const date = new Date("2026-02-27T04:00:57.655Z");
  expect(backupKey(date)).toBe("backups/db-backup-2026-02-27T04-00-57-655Z.json");
  expect(backupDate(backupKey(date))).toEqual(date);
});

it("keeps the last 30 days and the newest backup of each older month", () => {
  const recent = [key("2026-12-23T04:00:00Z"), key("2026-12-01T04:00:00Z")];
  const newest = [key("2026-10-31T04:00:00Z"), key("2026-09-30T04:00:00Z")];
  const superseded = [key("2026-10-30T04:00:00Z"), key("2026-09-01T04:00:00Z")];
  expect(backupsToPrune([...superseded, ...recent, ...newest], new Date("2026-12-24T00:00:00Z"))).toEqual(superseded);
});

it("never selects files it does not recognize", () => {
  expect(backupsToPrune(["backups/db-backup-manual.json", "backups/db-backup-old.json"], new Date())).toEqual([]);
});
