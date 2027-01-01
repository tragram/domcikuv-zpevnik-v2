// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import SelectOrEditList from "./SelectOrEditList";

const labels: Record<string, string> = { czech: "Čeština", polish: "Polština" };
const onValueChange = vi.fn();
let root: Root;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  onValueChange.mockClear();
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () => root.render(withI18n(
    <SelectOrEditList options={["czech", "polish"]} getLabel={(option) => labels[option] ?? option}
      value="czech" onValueChange={onValueChange} addNewText="Add" />,
  )));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const items = () => [...document.querySelectorAll<HTMLElement>('[data-slot="command-item"]')];

async function search(text: string) {
  await act(async () => document.querySelector<HTMLElement>('[role="combobox"]')!.click());
  const input = document.querySelector<HTMLInputElement>('[data-slot="command-input"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("shows the label of the selected option", () => {
  expect(document.querySelector('[role="combobox"]')!.textContent).toBe("Čeština");
});

it.each(["Polština", "polstina", "polish", "Polština "])("finds the option by %s and saves the option, not its label", async (text) => {
  await search(text);
  expect(items().map((item) => item.textContent)).toEqual(["Polština"]);
  await act(async () => items()[0].click());
  expect(onValueChange).toHaveBeenCalledWith("polish");
});

it("offers to add an unknown option", async () => {
  await search("klingon");
  expect(items()).toHaveLength(1);
  await act(async () => items()[0].click());
  expect(onValueChange).toHaveBeenCalledWith("klingon");
});
