import { expect, it } from "vitest";
import { rowLengthOptions } from "./columnLayout";

it.each([
  [1, [1]],
  [2, [2, 1]],
  [3, [3, 2, 1]],
  [4, [4, 2, 1]],
  [6, [6, 3, 2, 1]],
  [8, [8, 4, 3, 2, 1]],
])("splits a line of %i measures into even rows", (measures, options) => {
  expect(rowLengthOptions(measures)).toEqual(options);
});
