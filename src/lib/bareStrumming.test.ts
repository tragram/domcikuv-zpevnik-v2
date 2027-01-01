import { expect, it } from "vitest";
import { findBareStrumming, wrapBareStrumming } from "./bareStrumming";

const interlude = (head: string, ...lines: string[]) =>
  [`{start_of_interlude${head}}`, ...lines, "{end_of_interlude}"].join("\n");
const block = (head: string, ...lines: string[]) =>
  [`{start_of_strumming${head}}`, ...lines, "{end_of_strumming}"];

it("puts strumming in interludes into blocks and leaves the rest of the sheet alone", () => {
  const rest = "{start_of_verse}\n[C]d du\n{end_of_verse}\n";
  const sheet = rest + interlude(" 4/4: Intro", "[C][G]", "d d", "{comment: x}", "u u", "{comment: y}");
  expect(findBareStrumming(sheet)).toEqual([5, 7]);
  expect(wrapBareStrumming(sheet))
    .toBe(rest + interlude(": Intro", "[C][G]", ...block(" 4/4", "d d", "{comment: x}", "u u"), "{comment: y}"));
});

it("works beside tabs and finished blocks", () => {
  const before = ["{start_of_tab}", "d-d", "{end_of_tab}", ...block("", "d d")];
  expect(wrapBareStrumming(interlude("", ...before, "u u"))).toBe(interlude("", ...before, ...block("", "u u")));
});

it.each([
  interlude(": Solo", "𝄆 [C][G] 𝄇 (4x)", "[C] - [G]", "𝄆 [C] - 𝄇 x2", "[C]Hop hop"),
  interlude(" 4/4", "[C]"),
  interlude("", ...block(" 4/4", "d du")),
  "{start_of_chorus}\ndu du du\n{end_of_chorus}",
])("finds nothing in: %s", (sheet) => {
  expect(findBareStrumming(sheet)).toEqual([]);
  expect(wrapBareStrumming(sheet)).toBe(sheet);
});
