import { expect, it } from "vitest";
import { withLongLines, withoutLongLines } from "./long-lines";

it("adds the long lines after the sheet and removes them again", () => {
  const long = "la ".repeat(17).trim();
  const sheet = `{start_of_verse}\nLa\n${long}\n{end_of_verse}`;
  expect(withLongLines(sheet)).toBe(`${sheet}\n\n--- LINES OVER 48 CHARACTERS ---\n50: ${long}`);
  expect(withoutLongLines(withLongLines(sheet))).toBe(sheet);
});

it("says when there is none", () => {
  expect(withLongLines("[C]La")).toMatch(/\nnone$/);
});
