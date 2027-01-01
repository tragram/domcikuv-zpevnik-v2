import { describe, expect, it } from "vitest";
import { recallRepeatedSections, removeUnneededLabels, removeUnusedVerseNumbers, tidySheet } from "./tidySheet";

const section = (name: string, ...lines: string[]) =>
  [`{start_of_${name}}`, ...lines, `{end_of_${name.split(/[: ]/)[0]}}`].join("\n");
const sheet = (...parts: string[]) => parts.join("\n\n");

describe("removeUnusedVerseNumbers", () => {
  const numbered = sheet(section("verse: 1", "A"), section("verse:2.", "B"));

  it("removes numbers that nothing refers to, but no other labels", () => {
    expect(removeUnusedVerseNumbers(sheet(section("verse: 0", "I"), numbered, section("verse: Outro", "C"), "{chorus: 1}")))
      .toBe(sheet(section("verse: 0", "I"), section("verse", "A"), section("verse", "B"), section("verse: Outro", "C"), "{chorus: 1}"));
  });

  it("keeps all of them if one is recalled", () => {
    const recalled = sheet(numbered, "{verse: 2}");
    expect(removeUnusedVerseNumbers(recalled)).toBe(recalled);
  });

  it("keeps them if {verse} would start to mean another verse", () => {
    const mixed = sheet(section("verse", "First"), numbered, "{verse}");
    expect(removeUnusedVerseNumbers(mixed)).toBe(mixed);
  });
});

describe("removeUnneededLabels", () => {
  it("removes the label of the only chorus, also from its recalls", () => {
    expect(removeUnneededLabels(sheet(section("chorus: R", "A"), section("verse: V1", "B"), "{chorus: R}")))
      .toBe(sheet(section("chorus", "A"), section("verse", "B"), "{chorus}"));
  });

  it("keeps the labels if a recall would repeat another section without them", () => {
    const needed = sheet(section("chorus: R1", "A"), section("chorus: R2", "B"), "{chorus: R1}");
    expect(removeUnneededLabels(needed)).toBe(needed);
  });

  it("removes them if every recall repeats the latest section anyway", () => {
    expect(removeUnneededLabels(sheet(section("chorus: R1", "A"), "{chorus: R1}", section("chorus: R2", "B"), "{chorus: R2}")))
      .toBe(sheet(section("chorus", "A"), "{chorus}", section("chorus", "B"), "{chorus}"));
  });

  it("keeps names and the time signature", () => {
    const named = sheet(section("bridge: Pre-chorus", "A"), section("verse: Rec.", "B"), section("chorus: Outro", "C"));
    expect(removeUnneededLabels(named)).toBe(named);
    expect(removeUnneededLabels(section("interlude 4/4: I1", "[C]"))).toBe(section("interlude 4/4", "[C]"));
  });
});

describe("recallRepeatedSections", () => {
  it("replaces a section written out again, also with its label", () => {
    expect(recallRepeatedSections(sheet(section("chorus", "[C]A"), section("verse", "B"), section("chorus", "[C]A "), section("chorus", "[C]A"))))
      .toBe(sheet(section("chorus", "[C]A"), section("verse", "B"), "{chorus}", "{chorus}"));
    expect(recallRepeatedSections(sheet(section("chorus: R1", "A"), section("chorus: R2", "B"), section("chorus: R1", "A"))))
      .toBe(sheet(section("chorus: R1", "A"), section("chorus: R2", "B"), "{chorus: R1}"));
  });

  it.each([
    ["other chords", sheet(section("chorus", "[C]A"), section("chorus", "[G]A"))],
    ["another section in between", sheet(section("chorus", "A"), section("chorus", "B"), section("chorus", "A"))],
    ["another type", sheet(section("chorus", "A"), section("verse", "A"))],
    ["a name of its own", sheet(section("chorus", "A"), section("chorus: Outro", "A"))],
    ["interludes", sheet(section("interlude", "[C]"), section("interlude", "[C]"))],
    ["a variant waiting for a recall", sheet(section("chorus", "A"), "{start_of_variant: replace_last_line}\nB\n{end_of_variant}", section("chorus", "A"), "{chorus}")],
    ["a section after one that was not closed", sheet(section("verse", "A"), "{start_of_verse}\nB", section("verse", "A"))],
    ["empty sections", sheet(section("verse", ""), section("verse", ""))],
  ])("leaves alone: %s", (_, chordpro) => {
    expect(recallRepeatedSections(chordpro)).toBe(chordpro);
  });
});

it("tidies up repeat signs, spacing and chords inside syllables", () => {
  expect(tidySheet("{start_of_verse: 1}\n|: L[C]a la :|\n{end_of_verse}\n{chorus}"))
    .toBe("{start_of_verse}\n𝄆 [C]La la 𝄇\n{end_of_verse}\n\n{chorus}");
});
