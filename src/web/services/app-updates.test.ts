// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getIsOnline } from "~/hooks/use-is-online";

vi.mock("~/hooks/use-is-online", () => ({ getIsOnline: vi.fn(() => true), subscribeOnline: vi.fn() }));

const MINUTE = 60_000;
/** Receives the request to restart all tabs. */
const waiting = { postMessage: vi.fn() };
const registration = { active: {}, installing: null, waiting: undefined as typeof waiting | undefined, addEventListener: vi.fn(), update: vi.fn(async () => {}) };
let visibility: DocumentVisibilityState;
let otherTab: BroadcastChannel;
/** Otherwise earlier tests would count as open tabs. */
const channels: BroadcastChannel[] = [];
const RealChannel = BroadcastChannel;

/** A new start of the app with an update that finished downloading after it. */
async function start(path = "/song/a") {
  vi.resetModules();
  window.history.replaceState(null, "", path);
  const listeners = vi.spyOn(document, "addEventListener");
  const updates = await import("./app-updates");
  const stores = {
    search: (await import("~/features/SongList/searchStore")).useQueryStore,
    view: (await import("~/features/SongView/hooks/viewSettingsStore")).useViewSettingsStore,
  };
  registration.waiting = undefined;
  updates.startAppUpdates();
  const onVisibility = listeners.mock.calls.filter(([type]) => type === "visibilitychange").at(-1)![1] as () => void;
  await vi.waitFor(() => expect(updates.useAppUpdate.getState()).toBe("current"));
  registration.waiting = waiting;
  const setVisible = (state: DocumentVisibilityState) => { visibility = state; onVisibility(); };
  return {
    ...updates, ...stores,
    /** Whether the app restarts after someone was away. */
    async returnAfter(minutes: number) {
      setVisible("hidden");
      vi.setSystemTime(Date.now() + minutes * MINUTE);
      setVisible("visible");
      await new Promise((resolve) => setTimeout(resolve, 350));
      return waiting.postMessage.mock.calls.length > 0;
    },
  };
}

beforeEach(() => {
  visibility = "visible";
  vi.stubGlobal("BroadcastChannel", class extends RealChannel {
    constructor(name: string) { super(name); channels.push(this); }
  });
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01") });
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {
    controller: {}, addEventListener: vi.fn(), removeEventListener: vi.fn(), getRegistration: async () => registration,
  } });
});
afterEach(() => {
  channels.splice(0).forEach((channel) => channel.close());
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  localStorage.clear();
  vi.mocked(getIsOnline).mockReturnValue(true);
  vi.useRealTimers();
  vi.restoreAllMocks();
  waiting.postMessage.mockReset();
});

it.each(["/", "/song/a", "/gallery"])("restarts into a downloaded update after 10 minutes away on %s", async (path) => {
  const app = await start(path);
  expect(await app.returnAfter(9)).toBe(false);
  expect(await app.returnAfter(11)).toBe(true);
});

it("doesn't restart for an update that isn't downloaded yet, or offline", async () => {
  const app = await start();
  vi.mocked(getIsOnline).mockReturnValue(false);
  expect(await app.returnAfter(60)).toBe(false);
  vi.mocked(getIsOnline).mockReturnValue(true);
  registration.waiting = undefined;
  expect(await app.returnAfter(60)).toBe(false);
  expect(registration.update).toHaveBeenCalled();
});

it.each(["/edit/a", "/login", "/profile", "/admin", "/import", "/feed/someone"])("never restarts by itself on %s", async (path) => {
  expect(await (await start(path)).returnAfter(60)).toBe(false);
});

it("doesn't interrupt live sharing, a search, a video, a dialog or unsaved work", async () => {
  const app = await start();
  app.view.getState().actions.setShareSession(true);
  expect(await app.returnAfter(60)).toBe(false);
  app.view.getState().actions.setShareSession(false);

  app.search.getState().setQuery("something");
  expect(await app.returnAfter(60)).toBe(false);
  app.search.getState().setQuery("");

  for (const html of ["<iframe></iframe>", '<div role="dialog"></div>']) {
    document.body.innerHTML = html;
    expect(await app.returnAfter(60)).toBe(false);
  }
  document.body.innerHTML = "";

  const release = app.holdAppReload();
  expect(await app.returnAfter(60)).toBe(false);
  release();
  expect(await app.returnAfter(60)).toBe(true);
});

it("asks other tabs, and tells them when it is in use itself", async () => {
  const app = await start();
  const heard: unknown[] = [];
  let answer: string | undefined = "busy";
  otherTab = new BroadcastChannel("zpevnik-updates");
  otherTab.onmessage = ({ data }) => { heard.push(data); if (answer) otherTab.postMessage(answer); };
  expect(await app.returnAfter(60)).toBe(false);
  expect(heard).toEqual(["may-restart?"]);

  const ask = async () => {
    heard.length = 0;
    otherTab.postMessage("may-restart?");
    await new Promise((resolve) => setTimeout(resolve, 50));
    return heard;
  };
  answer = undefined;
  expect(await ask()).toEqual(["busy"]); // visible
  visibility = "hidden";
  expect(await ask()).toEqual([]);
  app.search.getState().setQuery("something");
  expect(await ask()).toEqual(["busy"]);
  app.search.getState().setQuery("");
  expect(await app.returnAfter(60)).toBe(true);
});
