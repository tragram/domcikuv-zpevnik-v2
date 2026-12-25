// @vitest-environment happy-dom
import { i18n } from "@lingui/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const STORE_NAME = "songview-settings-store";

// resetModules doesn't reset Lingui, so stores of a closed app would go on
// listening for language changes and saving their settings.
const listening = vi.spyOn(i18n, "on");
function closeApp() {
  for (const { value: stopListening } of listening.mock.results) stopListening();
  listening.mockClear();
}

/** Starts the app anew, with whatever the device has saved. */
async function openApp() {
  closeApp();
  vi.resetModules();
  const { setLocale } = await import("~/lib/i18n");
  const { useViewSettingsStore: store } = await import("./viewSettingsStore");
  return { setLocale, store, isCzech: () => store.getState().chords.czechChordNames };
}

beforeEach(() => {
  closeApp();
  localStorage.clear();
  vi.stubGlobal("navigator", { languages: ["cs-CZ"] });
});
afterEach(() => vi.unstubAllGlobals());

it("follows manual language switches for new people, also after a reload", async () => {
  const first = await openApp();
  expect(first.isCzech()).toBe(true);
  first.setLocale("en");
  expect(first.isCzech()).toBe(false);

  const second = await openApp();
  expect(second.isCzech()).toBe(false);
  second.setLocale("cs");
  expect(second.isCzech()).toBe(true);
});

it("keeps Czech notation in an English browser until English is chosen", async () => {
  vi.stubGlobal("navigator", { languages: ["en-US"] });
  const { setLocale, isCzech } = await openApp();
  expect(isCzech()).toBe(true);
  setLocale("cs");
  expect(isCzech()).toBe(true);
  setLocale("en");
  expect(isCzech()).toBe(false);
});

it("keeps the notation once the person has set it", async () => {
  const { setLocale, store, isCzech } = await openApp();
  store.getState().actions.setChordSettings({ showChords: false });
  setLocale("en");
  expect(isCzech()).toBe(false);
  store.getState().actions.setChordSettings({ czechChordNames: true });
  setLocale("cs");
  setLocale("en");
  expect(isCzech()).toBe(true);
  expect((await openApp()).isCzech()).toBe(true);
});

it.each([
  ["saved settings", () => localStorage.setItem(STORE_NAME, JSON.stringify({ state: { chords: { czechChordNames: true } }, version: 0 }))],
  ["only something else saved", () => localStorage.setItem("vite-ui-theme", "dark")],
  ["only a service worker", () => vi.stubGlobal("navigator", { languages: ["cs-CZ"], serviceWorker: { controller: {} } })],
])("changes nothing for existing people with %s", async (_, visitedBefore) => {
  visitedBefore();
  const { setLocale, isCzech } = await openApp();
  setLocale("en");
  expect(isCzech()).toBe(true);
  expect((await openApp()).isCzech()).toBe(true);
});
