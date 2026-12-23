import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { song, songVersion } from "../../src/lib/db/schema";

vi.mock("./env", () => ({ requireEnv: () => "test" }));
import { db } from "./remote-db";

afterEach(() => vi.unstubAllGlobals());

const raw = (columns: string[], rows: unknown[][]) =>
  Response.json({ success: true, result: [{ success: true, results: { columns, rows } }] });

describe("remote D1 row decoding", () => {
  it("decodes both list and single-row results", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => raw(["id"], [["song"]])));
    expect(await db.select({ id: song.id }).from(song)).toEqual([{ id: "song" }]);
    expect(await db.select({ id: song.id }).from(song).get()).toEqual({ id: "song" });
  });

  it("keeps columns that share a name in a join", async () => {
    const fetcher = vi.fn(async (_url: string, _init?: RequestInit) =>
      raw(["id", "id", "title"], [["s1", "v1", "Bella Ciao"]]),
    );
    vi.stubGlobal("fetch", fetcher);
    const rows = await db
      .select({ songId: song.id, versionId: songVersion.id, title: songVersion.title })
      .from(song)
      .innerJoin(songVersion, eq(song.currentVersionId, songVersion.id));
    expect(rows).toEqual([{ songId: "s1", versionId: "v1", title: "Bella Ciao" }]);
    expect(String(fetcher.mock.calls[0]?.[0])).toMatch(/\/raw$/);
  });

  it("returns undefined for a missing single row and rejects D1 errors", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(raw(["id"], []))
      .mockResolvedValueOnce(Response.json({ success: false, errors: [{ message: "Query failed" }] }));
    vi.stubGlobal("fetch", fetcher);
    expect(await db.select({ id: song.id }).from(song).get()).toBeUndefined();
    await expect(db.select({ id: song.id }).from(song)).rejects.toMatchObject({ cause: expect.objectContaining({ message: expect.stringContaining("Query failed") }) });
  });
});
