// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import { Key } from "src/lib/musicTypes";
import { KeyMenu } from "./TransposeSettings";

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const row = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find((item) => (item.getAttribute("aria-label") ?? item.textContent)?.startsWith(text));
const press = (element: Element, key: string) =>
  act(async () => void element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));

it("stays open after a change of the key, and the arrows go along the keys", async () => {
  const setKey = vi.fn();
  await act(async () => root.render(withI18n(
    <KeyMenu effectiveKey={Key.parse("C")} soundingKeyIndex={2} setSoundingKeyIndex={setKey} canResetKeyAndCapo={false} resetKeyAndCapo={vi.fn()} />,
  )));
  const button = container.querySelector("button")!;
  expect(button.textContent).toBe("D");
  await press(button, "Enter");
  expect(row("D")!.getAttribute("aria-checked")).toBe("true");
  await act(async () => row("F")!.click());
  expect(setKey).toHaveBeenCalledWith(5);
  expect(row("F")).toBeTruthy();
  await act(async () => row("F")!.focus());
  await press(row("F")!, "ArrowRight");
  expect(document.activeElement).toBe(row("F#"));
});

it("names the keys of a minor song as minor", async () => {
  await act(async () => root.render(withI18n(
    <KeyMenu effectiveKey={Key.parse("Am")} soundingKeyIndex={6} setSoundingKeyIndex={vi.fn()} canResetKeyAndCapo={false} resetKeyAndCapo={vi.fn()} />,
  )));
  const button = container.querySelector("button")!;
  expect(button.getAttribute("aria-label")).toBe("Song key: F#m");
  await press(button, "Enter");
  expect(row("Am")).toBeTruthy();
  expect(row("G#m")).toBeTruthy();
});
