// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider, type AnyRoute } from "@tanstack/react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import { SongData } from "src/lib/songData";
import { Route as LoginRoute } from "~/routes/(auth)/login";
import { DEFAULT_EDITOR_SETTINGS } from "./EditorSettings";
import EditorToolbar from "./EditorToolbar";
import { editorStateFromSong } from "./editor-state";

const signIn = vi.hoisted(() => ({ email: vi.fn() }));
vi.mock("src/web/lib/auth-client", () => ({ signIn, authClient: { getSession: vi.fn() } }));
vi.mock("src/web/lib/log-out", () => ({ logOut: vi.fn() }));
vi.mock("~/hooks/use-is-online", () => ({ useIsOnline: () => true, getIsOnline: () => true }));
vi.mock("~/hooks/use-user-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/hooks/use-user-data")>()),
  refreshUserData: async () => null,
}));
vi.mock("./components/EditorHelp", () => ({ default: () => null }));
vi.mock("./components/SettingsDropdown", () => ({ default: () => null }));
vi.mock("./components/DownloadButton", () => ({ default: () => null }));

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(() => vi.unstubAllGlobals());

it.each(["/edit/song", "/edit/song?version=opened&from=admin"])("returns from the login to the version whose draft is open at %s", async (address) => {
  signIn.email.mockImplementation(async (_: unknown, { onSuccess }: { onSuccess: () => Promise<void> }) => onSuccess());
  const song = new SongData({ id: "song", versionId: "opened", title: "Song", artist: "Artist", chordpro: "Lyrics",
    externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" });
  const rootRoute = createRootRoute({
    beforeLoad: ({ search }) => ({ redirectURL: (search as { redirect?: string }).redirect }),
  });
  const editRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/edit/$songId",
    component: () => (
      <EditorToolbar editorState={editorStateFromSong(song, "opened")} songData={song} versionId="opened" toolbarTop
        canBeSubmitted={false} validationErrors={[]} onBackupAndInitialize={() => {}} onLoadBackup={() => {}}
        onSubmitSuccess={() => {}} onUploadClick={() => {}} userData={null} editorSettings={DEFAULT_EDITOR_SETTINGS} />
    ),
  });
  const loginRoute = (LoginRoute as unknown as AnyRoute).update({ id: "/login", path: "/login", getParentRoute: () => rootRoute } as never);
  const router = createRouter({
    routeTree: rootRoute.addChildren([editRoute, loginRoute as never]),
    history: createMemoryHistory({ initialEntries: [address] }),
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      await router.load();
      root.render(withI18n(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>));
    });
    const button = [...container.querySelectorAll("button")].find((b) => b.textContent === "Log in")!;
    await act(async () => button.click());
    await vi.waitFor(() => expect(container.querySelector("form")).not.toBeNull());
    container.querySelector<HTMLInputElement>("#email")!.value = "reader@example.test";
    container.querySelector<HTMLInputElement>("#password")!.value = "password";
    await act(async () => {
      container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/edit/song"));
    expect(router.state.location.search).toMatchObject({ version: "opened", ...(address.includes("admin") && { from: "admin" }) });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
