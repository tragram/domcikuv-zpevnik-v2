// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import FancySwitch from "./FancySwitch";

const animate = vi.fn(() => ({ pause: vi.fn(), play: vi.fn(), cancel: vi.fn() }));
let container: HTMLDivElement;
let root: Root;

const show = (value: string) => root.render(
  <FancySwitch
    options={["a", "b", "c"].map((name) => ({ value: name, label: `Option ${name}`, icon: <svg /> }))}
    selectedOption={value}
    setSelectedOption={show}
    labelClassName="hidden"
  >
    <button type="button" onClick={() => show("a")}>Reset</button>
  </FancySwitch>,
);
const option = (name: string) => container.querySelector<HTMLButtonElement>(`[aria-label="Option ${name}"]`)!;
const pressed = () => [...container.querySelectorAll('[aria-pressed="true"]')].map((button) => button.getAttribute("aria-label"));
const pills = () => container.querySelectorAll(".bg-brand");
const render = (value: string) => act(() => show(value));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLElement.prototype.animate = animate as never;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  animate.mockClear();
  vi.unstubAllGlobals();
});

it("has the pill in the selected option from the first paint, and slides it in once", () => {
  render("b");
  expect(pressed()).toEqual(["Option b"]);
  expect(option("b").contains(pills()[0])).toBe(true);
  // The pill, and the switch that clips it meanwhile.
  expect(animate).toHaveBeenCalledTimes(2);
});

it("moves the pill after a click, also one on an extra button", () => {
  render("b");
  animate.mockClear();
  act(() => option("c").click());
  expect(pressed()).toEqual(["Option c"]);
  expect(pills()).toHaveLength(1);
  expect(option("c").contains(pills()[0])).toBe(true);
  expect(animate).toHaveBeenCalledTimes(1);
  act(() => [...container.querySelectorAll("button")].at(-1)!.click());
  expect(pressed()).toEqual(["Option a"]);
  expect(animate).toHaveBeenCalledTimes(2);
});

it("does not animate a change with another cause, such as a song that finished loading", () => {
  render("b");
  animate.mockClear();
  render("a");
  expect(pressed()).toEqual(["Option a"]);
  expect(animate).not.toHaveBeenCalled();
});

it("highlights nothing for a value that is not among the options", () => {
  render("other");
  expect(pressed()).toEqual([]);
  expect(pills()).toHaveLength(0);
  act(() => option("a").click());
  expect(pressed()).toEqual(["Option a"]);
  expect(animate).not.toHaveBeenCalled();
});
