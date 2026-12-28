// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import { useViewSettingsStore, type FitScreenMode } from "../hooks/viewSettingsStore";
import { LayoutSettingsToolbar } from "./LayoutSettings";

vi.mock("~/components/FancySwitch", () => ({ default: () => null }));
afterEach(() => vi.unstubAllGlobals());

it.each<[FitScreenMode, boolean]>([["fitXY", false], ["none", false], ["fitX", true]])(
  "in %s, the columns button is disabled: %s", async (fitScreenMode, disabled) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => useViewSettingsStore.getState().actions.setLayoutSettings({ fitScreenMode, multiColumns: true }));
    await act(async () => root.render(withI18n(<LayoutSettingsToolbar fullScreenHandle={{} as never} />)));
    expect(container.querySelector<HTMLButtonElement>('[aria-label="Multicolumn view"]')!.disabled).toBe(disabled);
    await act(async () => root.unmount());
  },
);
