import { expect, it } from "vitest";
import { findTag } from "./song-tag-labels";

it.each([
  ["pohádka", "fairy-tale"], ["POHADKA ", "fairy-tale"], ["pohádky", "fairy-tale"], ["fairy tales", "fairy-tale"],
  ["lidové", "folk"], ["folk", "folk"], ["muzikály", "musical"], ["musical", "musical"], ["znělka", "theme-tune"],
  ["filmy", "film"], ["překlad", "translation"], ["translations", "translation"],
])("finds the tag for %s", (query, tag) => expect(findTag(query)).toBe(tag));

it.each(["", "poh", "them", "musím", "pohádka o", "lidice"])("sees no tag in '%s'", (query) =>
  expect(findTag(query)).toBeUndefined());
