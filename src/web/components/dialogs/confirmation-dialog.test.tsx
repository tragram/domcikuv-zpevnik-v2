// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import ConfirmationDialog from "./confirmation-dialog";

let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(console, "error").mockImplementation(() => {});
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const button = (text: string) =>
  [...document.querySelectorAll("button")].find((candidate) => candidate.textContent === text);
const open = async (onConfirm: () => void | Promise<unknown>) => {
  await act(async () => root.render(withI18n(
    <ConfirmationDialog trigger={<button>Delete</button>} title="Sure?" description="Really?" onConfirm={onConfirm} />,
  )));
  await act(async () => button("Delete")!.click());
};
const isOpen = () => !!document.querySelector("[role=alertdialog]");

it("stays open and busy until the action finishes", async () => {
  const action = Promise.withResolvers<void>();
  await open(() => action.promise);
  await act(async () => button("Continue")!.click());
  expect(isOpen()).toBe(true);
  expect(button("Processing...")!.disabled).toBe(true);
  expect(button("Cancel")!.disabled).toBe(true);
  await act(async () => {
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  expect(isOpen()).toBe(true);
  await act(async () => action.resolve());
  expect(isOpen()).toBe(false);
});

it("stays open for another try when the action fails", async () => {
  const action = vi.fn().mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce(undefined);
  await open(action);
  await act(async () => button("Continue")!.click());
  expect(isOpen()).toBe(true);
  await act(async () => button("Continue")!.click());
  expect(action).toHaveBeenCalledTimes(2);
  expect(isOpen()).toBe(false);
});
