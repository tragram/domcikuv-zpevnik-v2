// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { AdminApi } from "src/worker/api-client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import { SongsSettingsMenu } from "./songs-settings-menu";
import { useSongsTableSettings } from "./songs-table-settings";

const resetDB = vi.hoisted(() => vi.fn());
vi.mock("~/services/admin-hooks", () => ({
  useResetVersionDB: () => ({ mutateAsync: resetDB, isPending: false }),
  useAutofillSettings: () => ({ data: undefined, isPending: true }),
  useSaveAutofillSettings: () => ({ isPending: false, reset: vi.fn() }),
}));

/** Stands in for the songs table, which reads the same settings elsewhere. */
function TableProbe() {
  const { hiddenColumns, autoGenerateIllustration } = useSongsTableSettings();
  return <output>{JSON.stringify({ hiddenColumns, autoGenerateIllustration })}</output>;
}

let root: Root;
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () =>
    root.render(withI18n(<><SongsSettingsMenu adminApi={{} as AdminApi} /><TableProbe /></>)),
  );
  await act(async () => {
    document.querySelector("button")!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  localStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const click = (selector: string, text: string) =>
  act(async () => {
    const element = [...document.querySelectorAll<HTMLElement>(selector)].find(
      (candidate) => candidate.textContent?.includes(text),
    );
    if (!element) throw new Error(`No ${selector} with "${text}"`);
    element.click();
  });

it("passes changed settings on to the table and stays open", async () => {
  await click("[role=menuitemcheckbox]", "Artist");
  await click("[role=menuitemcheckbox]", "Auto-illustrate");
  expect(JSON.parse(document.querySelector("output")!.textContent!)).toEqual({
    hiddenColumns: ["artist"],
    autoGenerateIllustration: true,
  });
});

it("opens the settings of the AI models", async () => {
  await click("[role=menuitem]", "Editor AI models");
  expect(document.querySelector("[role=dialog]")?.textContent).toContain("Editor AI Models");
});

it("resets the DB version only after confirmation", async () => {
  await click("[role=menuitem]", "Reset DB version");
  expect(resetDB).not.toHaveBeenCalled();
  await click("[role=alertdialog] button", "Yes, Reset DB Version");
  expect(resetDB).toHaveBeenCalledOnce();
});
