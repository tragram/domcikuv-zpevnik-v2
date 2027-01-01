import { expect, it } from "vitest";
import { findLongLines } from "./longLines";

const words = (length: number) => "la ".repeat(length).slice(0, length - 1) + "a";
const section = (type: string, line: string) => `{start_of_${type}}\n${line}\n{end_of_${type.split(/[: ]/)[0]}}`;

it("lists only lines over 48 characters", () => {
  expect(findLongLines(section("verse", `${words(48)}\n${words(49)}`))).toMatchObject([{ length: 49, text: words(49) }]);
});

it("counts chord letters, but not their brackets", () => {
  const line = `[Ami]${words(46)}`;
  expect(findLongLines(section("verse", line))).toMatchObject([{ index: 1, length: 49, text: line }]);
});

it.each(["chorus", "verse: V1", "bridge: Pre-chorus"])("counts the margin of {start_of_%s}", (type) => {
  expect(findLongLines(section(type, words(44)))).toMatchObject([{ length: 49, text: words(44) }]);
});

it.each(["verse", "variant: replace_last_line"])("counts no margin in {start_of_%s}", (type) => {
  expect(findLongLines(section(type, words(44)))).toEqual([]);
});

it.each([
  section("tab", `E|${"-".repeat(60)}|`),
  section("strumming 4/4", "𝄆 [C]d du -u du | [G]d du -u du | [C]d du -u du | [G]d du -u du 𝄇"),
  section("interlude: Intro", `𝄆 ${"[Cmaj7]".repeat(12)} 𝄇 (4x)`),
  section("verse", "[Cmaj7]".repeat(12)),
  `{comment: ${words(60)}}`,
])("ignores what is not sung: %s", (sheet) => {
  expect(findLongLines(sheet)).toEqual([]);
});
