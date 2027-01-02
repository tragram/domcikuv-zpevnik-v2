import { describe, expect, it } from "vitest";
import { editorContentPatchSchema, editorSubmitSchema } from "./contracts/editor-schema";
import { normalizeTags, parseTags } from "./song-tags";

describe("song tags", () => {
  it("have one spelling, whatever the order, case and repetition", () => {
    expect(normalizeTags("musical;Fairy-Tale; musical")).toBe("fairy-tale; musical");
    expect(normalizeTags("")).toBeNull();
    expect(parseTags(null)).toEqual([]);
    expect(parseTags("folk; removed-tag")).toEqual(["folk"]);
  });
});

describe("editorSubmitSchema.tags", () => {
  const base = { title: "T", artist: "A", chordpro: "x" };

  it("stores one spelling and clears with an empty text", () => {
    expect(editorSubmitSchema.parse({ ...base, tags: "musical; fairy-tale" }).tags).toBe("fairy-tale; musical");
    expect(editorSubmitSchema.parse({ ...base, tags: "" }).tags).toBeNull();
  });

  it("tells a missing field from an empty one: apps from before the tags don't send it", () => {
    expect(editorSubmitSchema.parse(base).tags).toBeUndefined();
    expect(editorContentPatchSchema.parse({ title: "T" })).not.toHaveProperty("tags", null);
  });

  it("names an unknown tag", () => {
    expect(editorSubmitSchema.safeParse({ ...base, tags: "folk; rock" }).error?.issues[0].message).toBe("Unknown tag: rock");
  });
});
