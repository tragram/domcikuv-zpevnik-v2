// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { DropdownMenu, DropdownMenuContent } from "~/components/ui/dropdown-menu";
import { withI18n } from "~/lib/test-i18n";
import { useViewSettingsStore, type FitScreenMode } from "../hooks/viewSettingsStore";
import { LayoutSettingsDropdownSection } from "./LayoutSettings";

afterEach(() => vi.unstubAllGlobals());

it.each<[FitScreenMode, boolean]>([["fitXY", false], ["none", false], ["fitX", true]])(
  "in %s, the columns are disabled: %s", async (fitScreenMode, disabled) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const root = createRoot(document.createElement("div"));
    act(() => useViewSettingsStore.getState().actions.setLayoutSettings({ fitScreenMode, multiColumns: true }));
    await act(async () => root.render(withI18n(
      <DropdownMenu open><DropdownMenuContent><LayoutSettingsDropdownSection /></DropdownMenuContent></DropdownMenu>,
    )));
    const columns = document.querySelector('[role="menuitem"][aria-label^="Columns"]')!;
    expect(columns.hasAttribute("data-disabled")).toBe(disabled);
    await act(async () => root.unmount());
  },
);
