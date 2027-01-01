// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import { SheetSuggestions } from "./SheetSuggestions";

const onShowLine = vi.fn();
const onFix = vi.fn();
let root: Root;
let container: HTMLElement;
const show = (content: string) => act(async () => root.render(withI18n(
  <SheetSuggestions content={content} disabled={false} onShowLine={onShowLine} onFix={onFix} />,
)));
const click = (text: string) => act(async () => {
  Array.from(container.querySelectorAll("button")).find((button) => button.textContent?.includes(text))?.click();
});

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  localStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("is not there when the sheet is fine", async () => {
  await show("{start_of_verse}\n[C]Skákal pes\n{end_of_verse}");
  expect(container.textContent).toBe("");
});

it("starts closed, then shows the places one by one and fixes them", async () => {
  await show("{start_of_verse}\nd[C]upou\nskákal\nd[G]upou\n{end_of_verse}");
  expect(container.textContent).toBe("1 suggestion for the sheet");
  await click("suggestion");
  await click("Chords inside a syllable");
  await click("Chords inside a syllable");
  await click("Chords inside a syllable");
  expect(onShowLine.mock.calls).toEqual([[1], [3], [1]]);
  await click("Fix");
  expect(onFix.mock.calls[0][0]("{start_of_verse}\nd[C]upou\n{end_of_verse}")).toContain("[C]dupou");
});
