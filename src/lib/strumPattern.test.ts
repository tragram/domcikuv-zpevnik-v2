import { describe, expect, it } from "vitest";
import {
  beatCountLabel,
  parseInterludeLine,
  parseTimeSignature,
  type StrumItem,
} from "./strumPattern";

/** Compact view of the items: beats as "stroke[!][@chords]" slot lists. */
const summary = (items: StrumItem[]) =>
  items.map((item) => {
    switch (item.type) {
      case "beat":
        return item.beat.slots
          .map(
            (slot) =>
              `${slot.stroke}${slot.accented ? "!" : ""}${slot.chords.length ? `@${slot.chords.join("+")}` : ""}`,
          )
          .join(" ");
      case "repeatCount":
        return `×${item.count}`;
      case "chords":
        return `chords:${item.chords.join("+")}`;
      default:
        return item.type;
    }
  });

describe("parseTimeSignature", () => {
  it("reads N/M", () => {
    expect(parseTimeSignature("4/4")).toEqual({ beats: 4, unit: 4 });
    expect(parseTimeSignature(" 6 / 8 ")).toEqual({ beats: 6, unit: 8 });
  });

  it("rejects anything else", () => {
    expect(parseTimeSignature("4")).toBeNull();
    expect(parseTimeSignature("0/4")).toBeNull();
    expect(parseTimeSignature("four")).toBeNull();
  });
});

describe("parseInterludeLine", () => {
  it("splits each beat evenly between its strokes", () => {
    const line = parseInterludeLine("d du udu");
    expect(line.kind).toBe("strum");
    const beats = line.items.flatMap((item) =>
      item.type === "beat" ? [item.beat.slots.map((s) => [s.start, s.duration])] : [],
    );
    expect(beats).toEqual([
      [[0, 1]],
      [[1, 0.5], [1.5, 0.5]],
      [[2, 1 / 3], [2 + 1 / 3, 1 / 3], [2 + 2 / 3, 1 / 3]],
    ]);
    expect(line.measures).toEqual([3]);
  });

  it("parses muted and accented strokes", () => {
    expect(summary(parseInterludeLine("Dw mU").items)).toEqual([
      "down! mutedDown",
      "mutedUp up!",
    ]);
  });

  it("attaches chords to the stroke after them", () => {
    expect(summary(parseInterludeLine("[C]d d[G]u [Am] du [F]").items)).toEqual([
      "down@C",
      "down up@G",
      "down@Am up",
      "chords:F",
    ]);
  });

  it("treats a dash inside a group as a silent slot", () => {
    expect(summary(parseInterludeLine("-u").items)).toEqual(["rest up"]);
  });

  it("parses x as a mute, accented when upper-case", () => {
    expect(summary(parseInterludeLine("x X -x").items)).toEqual([
      "mute",
      "mute!",
      "rest mute",
    ]);
  });

  it("merges x after d or u into one stopped stroke", () => {
    expect(summary(parseInterludeLine("ux dux DX uX w[C]x").items)).toEqual([
      "stoppedUp",
      "down stoppedUp",
      "stoppedDown!",
      "stoppedUp!",
      // a chord in between keeps them apart
      "mutedDown mute@C",
    ]);
    expect(parseInterludeLine("ux dux").measures).toEqual([2]);
  });

  it("gives standalone rests a halving length", () => {
    const line = parseInterludeLine("- -- --- du");
    const beats = line.items.flatMap((item) =>
      item.type === "beat" ? [[item.beat.duration, item.beat.slots[0].start]] : [],
    );
    expect(beats).toEqual([
      [1, 0],
      [0.5, 1],
      [0.25, 1.5],
      [1, 1.75],
    ]);
  });

  it("ends measures at bar lines and repeat signs", () => {
    const line = parseInterludeLine("𝄆 d du | u 𝄇 (2x) |: d :| x4");
    expect(summary(line.items)).toEqual([
      "repeatStart",
      "down",
      "down up",
      "bar",
      "up",
      "repeatEnd",
      "×2",
      "repeatStart",
      "down",
      "repeatEnd",
      "×4",
    ]);
    expect(line.measures).toEqual([2, 1, 1]);
  });

  it("checks measure lengths against the time signature", () => {
    const line = parseInterludeLine("d du u | d -- u | d d d d", {
      beats: 4,
      unit: 4,
    });
    expect(line.issues).toEqual([
      { type: "measureLength", measure: 1, beats: 3, expected: 4 },
      { type: "measureLength", measure: 2, beats: 2.5, expected: 4 },
    ]);
  });

  it("keeps chord-only lines, with repeats, counts and comments, as chords", () => {
    for (const line of [
      "[C][G][Ami][F]",
      "𝄆 [A][A][G][D] 𝄇 (4x)",
      "𝄆 [C] 𝄇 4x {comment: sólo}",
      "{comment: Riff (6x)}",
      "| [C] | [G] |",
    ]) {
      expect(parseInterludeLine(line)).toMatchObject({ kind: "chords", issues: [] });
    }
  });

  it("flags anything else, such as lyrics", () => {
    expect(parseInterludeLine("𝄆 [A][G] 𝄇 A. I. D. S.")).toMatchObject({
      kind: "invalid",
    });
    expect(parseInterludeLine("Riff [Am][G][E]").issues).toEqual([
      { type: "unknownText", text: "Riff" },
    ]);
    expect(parseInterludeLine("d q").issues).toEqual([
      { type: "unknownText", text: "q" },
    ]);
  });
});

describe("beatCountLabel", () => {
  it("counts beats, eighths, sixteenths and triplets", () => {
    expect([0, 0.25, 0.5, 0.75, 1].map(beatCountLabel)).toEqual([
      "1",
      "e",
      "&",
      "a",
      "2",
    ]);
    expect([1 / 3, 2 / 3].map(beatCountLabel)).toEqual(["&", "a"]);
  });
});
