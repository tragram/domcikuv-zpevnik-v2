import { describe, expect, it } from "vitest";
import {
  metronomeBeatNote,
  metronomeBeatsPerBar,
  metronomeClicksPerBeat,
  normalizeTimeSignature,
} from "./time-signature";
import { editorSubmitSchema } from "./contracts/editor-schema";

describe("normalizeTimeSignature", () => {
  it.each([
    ["4/4", "4/4"],
    ["3/4", "3/4"],
    [" 6 / 8 ", "6/8"],
    ["12/8", "12/8"],
    ["05/4", "5/4"],
  ])("accepts %j as %j", (input, expected) => {
    expect(normalizeTimeSignature(input)).toBe(expected);
  });

  it.each(["", "4", "4/3", "0/4", "33/4", "3:4", "3/4/4", "C"])(
    "rejects %j",
    (input) => {
      expect(normalizeTimeSignature(input)).toBeNull();
    },
  );
});

describe("metronomeBeatsPerBar", () => {
  it.each([
    ["4/4", 4],
    ["3/4", 3],
    ["2/2", 2],
    ["6/8", 2],
    ["12/8", 4],
    ["3/8", 3],
    ["5/8", 5],
    [null, 0],
    ["junk", 0],
  ])("%j accents every %i beats", (input, expected) => {
    expect(metronomeBeatsPerBar(input)).toBe(expected);
  });
});

describe("metronomeClicksPerBeat", () => {
  it.each([
    ["6/8", 3],
    ["9/8", 3],
    ["12/8", 3],
    ["2/2", 2],
    ["4/4", 1],
    ["3/4", 1],
    ["3/8", 1],
    ["5/8", 1],
    [null, 1],
    ["junk", 1],
  ])("%j has %i clicks per beat", (input, expected) => {
    expect(metronomeClicksPerBeat(input)).toBe(expected);
  });
});

describe("metronomeBeatNote", () => {
  it("is the beat unit in simple meters", () => {
    expect(metronomeBeatNote("4/4")).toEqual({ value: 4, dotted: false });
    expect(metronomeBeatNote("2/2")).toEqual({ value: 2, dotted: false });
    expect(metronomeBeatNote("3/8")).toEqual({ value: 8, dotted: false });
  });

  it("is a dotted quarter in compound meters", () => {
    for (const ts of ["6/8", "9/8", "12/8"]) {
      expect(metronomeBeatNote(ts)).toEqual({ value: 4, dotted: true });
    }
  });

  it("falls back to a quarter without a valid meter", () => {
    expect(metronomeBeatNote(undefined)).toEqual({ value: 4, dotted: false });
    expect(metronomeBeatNote("waltz")).toEqual({ value: 4, dotted: false });
  });
});

describe("editorSubmitSchema.timeSignature", () => {
  const base = { title: "T", artist: "A", chordpro: "[C]x" };

  it("stores the canonical form and clears empty input", () => {
    expect(editorSubmitSchema.parse({ ...base, timeSignature: "3 / 4" }).timeSignature).toBe("3/4");
    expect(editorSubmitSchema.parse({ ...base, timeSignature: "" }).timeSignature).toBeNull();
    expect(editorSubmitSchema.parse(base).timeSignature).toBeNull();
  });

  it("rejects malformed values", () => {
    expect(editorSubmitSchema.safeParse({ ...base, timeSignature: "3/5" }).success).toBe(false);
  });
});
