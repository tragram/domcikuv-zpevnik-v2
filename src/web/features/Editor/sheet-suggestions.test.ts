import { expect, it } from "vitest";
import { findSuggestions } from "./sheet-suggestions";

const verse = (...lines: string[]) => ["{start_of_verse}", ...lines, "{end_of_verse}"].join("\n");
const found = (sheet: string) => findSuggestions(sheet).map(({ id, lines }) => [id, lines]);
const line = "na na na";

it("says nothing about a good sheet, an empty one or text without sections", () => {
  expect(found(verse("[C]Skákal pes, [G]přes oves"))).toEqual([]);
  expect(found("")).toEqual([]);
  expect(found("Skákal p[C]es,přes oves")).toEqual([]);
});

it("offers to move chords to the start of the syllable", () => {
  const sheet = verse("Skákal pes", "a d[C]upou skákal ještě dál");
  const [suggestion] = findSuggestions(sheet);
  expect(suggestion).toMatchObject({ id: "chords", lines: [2] });
  expect(suggestion.fix?.(sheet)).toContain("a [C]dupou");
});

it("offers the repeat signs", () => {
  const sheet = verse("|: [C]Skákal pes :|");
  const [suggestion] = findSuggestions(sheet);
  expect(suggestion).toMatchObject({ id: "repeats", lines: [1] });
  expect(suggestion.fix?.(sheet)).toContain("𝄆 [C]Skákal pes 𝄇");
});

it("offers to remove labels only if they are not needed", () => {
  const numbered = "{start_of_verse: 1}\nSkákal pes\n{end_of_verse}";
  expect(found(numbered)).toEqual([["labels", [0]]]);
  expect(found(`${numbered}\n{verse: 1}`)).toEqual([]);
  expect(found("{start_of_chorus: R}\nSkákal pes\n{end_of_chorus}\n{chorus: R}")).toEqual([["labels", [0, 3]]]);
});

it("finds unknown chords, but not in tabs or where nothing is played", () => {
  expect(found(verse("[Xyz]Skákal pes"))).toEqual([["unknownChords", [1]]]);
  expect(found(verse("[N.C.]Skákal [*pauza]pes"))).toEqual([]);
  expect(found("{start_of_tab}\nE|--[3]--|\n{end_of_tab}")).toEqual([]);
});

it("offers to add a missing space after a comma, also before a chord", () => {
  const sheet = verse("Skákal pes,přes oves", "přes zelenou,[C]louku", "{comment: 1,a}");
  const [suggestion] = findSuggestions(sheet);
  expect(suggestion).toMatchObject({ id: "commas", lines: [1, 2] });
  expect(suggestion.fix?.(sheet)).toBe(verse("Skákal pes, přes oves", "přes zelenou, [C]louku", "{comment: 1,a}"));
});

it("finds long lines", () => {
  expect(found(verse("Skákal pes", "la ".repeat(20).trim()))).toEqual([["longLines", [2]]]);
});

it("finds long sections without an empty line", () => {
  expect(found(verse(...Array<string>(8).fill(line)))).toEqual([["halves", [0]]]);
  expect(found(verse(...Array<string>(4).fill(line), "", ...Array<string>(4).fill(line)))).toEqual([]);
});

it("does not count strumming as lines of a section", () => {
  const strumming = ["{start_of_strumming 4/4}", "[C]d du -u du", "{end_of_strumming}"];
  expect(found(verse(...strumming, ...Array<string>(7).fill(line)))).toEqual([]);
  expect(found(verse(...strumming, ...Array<string>(8).fill(line)))).toEqual([["halves", [0]]]);
});

it("offers to put strumming in interludes into a block", () => {
  const sheet = "{start_of_interlude 4/4}\n[C]d du -u du\n{end_of_interlude}";
  const [suggestion, ...others] = findSuggestions(sheet);
  expect(others).toEqual([]);
  expect(suggestion).toMatchObject({ id: "strumming", lines: [1] });
  const fixed = suggestion.fix?.(sheet) ?? "";
  expect(fixed).toContain("{start_of_strumming 4/4}\n[C]d du -u du\n{end_of_strumming}");
  expect(findSuggestions(fixed)).toEqual([]);
});

it("finds lyrics in interludes", () => {
  const interlude = (...lines: string[]) => ["{start_of_interlude: Solo}", ...lines, "{end_of_interlude}"].join("\n");
  expect(found(interlude("[C]Hop hop", "{comment: pes}", "[G]hej"))).toEqual([["interludes", [1, 3]]]);
  expect(found(interlude("𝄆 [C][G] 𝄇 (4x)", "[C] - [G]", "{start_of_tab}", "e|--3--|", "{end_of_tab}",
    "{start_of_strumming}", "d du", "{end_of_strumming}"))).toEqual([]);
});

it("finds a section that only repeats an earlier one of the same type", () => {
  expect(found(`${verse(line)}\n\n${verse(line)}`)).toEqual([["recalls", [4]]]);
  expect(found(`${verse(line)}\n\n${verse(line).replaceAll("verse", "chorus")}`)).toEqual([]);
});

it("offers to replace it only if the recall would repeat the right section", () => {
  const fixOf = (...lines: string[]) =>
    findSuggestions(lines.map((text) => verse(text)).join("\n\n")).find(({ id }) => id === "recalls")?.fix;
  expect(fixOf("Pes", "Pes")?.(`${verse("Pes")}\n\n${verse("Pes")}`)).toBe(`${verse("Pes")}\n\n{verse}`);
  expect(fixOf("Pes", "Kos", "Pes")).toBeUndefined();
});
