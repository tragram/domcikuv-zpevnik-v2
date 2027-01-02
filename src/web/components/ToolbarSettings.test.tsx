// @vitest-environment happy-dom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useViewSettingsStore } from "~/features/SongView/hooks/viewSettingsStore";
import { withI18n } from "~/lib/test-i18n";
import { ToolbarSettings } from "./ToolbarSettings";
import { DropdownMenuItem } from "./ui/dropdown-menu";

vi.mock("@tanstack/react-router", () => ({}));
vi.mock("~/features/SongList/useBaseSongs", () => ({}));
vi.mock("./ThemeToggle", () => ({ DropdownThemeToggle: () => <p>Theme toggle</p> }));
vi.mock("./usePWAInstall", () => ({ default: () => null }));
vi.mock("~/features/DevTools/DevToolsMenuItem", () => ({ DevToolsMenuItem: () => null }));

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

const menu = () => document.querySelector<HTMLElement>('[role="menu"]');
const row = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find((item) => item.textContent?.includes(text))!;
const click = (element: HTMLElement) => act(async () => element.click());
const press = (element: Element, key: string) =>
  act(async () => void element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
const openMenu = () => press(container.querySelector("button")!, "Enter");

async function render(props: Partial<ComponentProps<typeof ToolbarSettings>>) {
  await act(async () => root.render(withI18n(<ToolbarSettings songs={[]} {...props} />)));
  await openMenu();
}
const action = <DropdownMenuItem>Some action</DropdownMenuItem>;

it("opens a page of settings and returns to its row", async () => {
  await render({ isSongOpen: true, children: action });
  for (const text of ["Some action", "Layout", "Chords", "App"]) expect(row(text)).toBeTruthy();
  expect(menu()!.textContent).not.toContain("Czech notation");

  await click(row("Chords"));
  expect(row("Czech notation")).toBeTruthy();
  expect(row("Some action")).toBeUndefined();
  expect(document.activeElement).toBe(row("Chords"));

  await click(row("Chords"));
  expect(row("Some action")).toBeTruthy();
  expect(document.activeElement).toBe(row("Chords"));
});

it("opens and leaves a page with the arrow keys", async () => {
  await render({ isSongOpen: true, children: action });
  await press(row("Layout"), "ArrowRight");
  expect(row("Repeat sections")).toBeTruthy();
  await press(row("Repeat sections"), "ArrowLeft");
  expect(document.activeElement).toBe(row("Layout"));
  expect(row("Some action")).toBeTruthy();
});

it("stays on the page after a change, and starts from the first page when reopened", async () => {
  await render({ isSongOpen: true, children: action });
  await click(row("Chords"));
  const before = useViewSettingsStore.getState().chords.czechChordNames;
  await click(row("Czech notation"));
  expect(useViewSettingsStore.getState().chords.czechChordNames).toBe(!before);
  expect(row("Czech notation")).toBeTruthy();

  await press(menu()!, "Escape");
  expect(menu()).toBeNull();
  // Radix gives the focus back to the button a moment later.
  await vi.waitFor(() => expect(document.activeElement).toBe(container.querySelector("button")));
  await openMenu();
  expect(row("Some action")).toBeTruthy();
});

it("chooses the columns by click, and goes through the choices with the row", async () => {
  const columns = () => {
    const { multiColumns, smartColumns } = useViewSettingsStore.getState().layout;
    return multiColumns ? (smartColumns ? "auto" : 2) : 1;
  };
  act(() => useViewSettingsStore.getState().actions.setLayoutSettings({ fitScreenMode: "fitXY", multiColumns: false }));
  await render({ isSongOpen: true, children: action });
  await click(row("Layout"));
  await click([...row("Columns").querySelectorAll("span")].find((option) => option.textContent === "Auto")!);
  expect(columns()).toBe("auto");
  for (const next of [1, 2, "auto"]) {
    await click(row("Columns"));
    expect(columns()).toBe(next);
  }
});

it("resets the seen songs from their row, without switching it", async () => {
  localStorage.setItem("songsBannedFromRandom", JSON.stringify(["a", "b"]));
  await render({ appSettingsInline: true });
  const seen = row("Ban seen songs");
  expect(seen.textContent).toContain("Seen today: 2/0");
  const checked = seen.getAttribute("aria-checked");

  act(() => seen.focus());
  await press(seen, "ArrowRight");
  const link = seen.querySelector("button")!;
  expect(document.activeElement).toBe(link);
  await press(link, "ArrowLeft");
  expect(document.activeElement).toBe(seen);

  await click(link);
  expect(seen.textContent).toContain("Seen today: 0/0");
  expect(seen.querySelector("button")).toBeNull();
  expect(seen.getAttribute("aria-checked")).toBe(checked);
  expect(document.activeElement).toBe(seen);
});

it("offers only the app settings without those of a song", async () => {
  await render({ children: action });
  expect(row("App")).toBeTruthy();
  expect(row("Layout")).toBeUndefined();
  expect(row("Chords")).toBeUndefined();
});

it("can show the app settings directly, after the actions", async () => {
  await render({ appSettingsInline: true, children: action });
  expect(row("Some action")).toBeTruthy();
  expect(menu()!.textContent).toContain("Theme toggle");
  expect(menu()!.textContent).toContain("High contrast");
});
