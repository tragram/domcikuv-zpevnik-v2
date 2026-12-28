// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SongData } from "src/lib/songData";
import type { UserData } from "~/hooks/use-user-data";
import { withI18n } from "~/lib/test-i18n";
import { submitSongVersion } from "~/services/editor-service";
import { DEFAULT_EDITOR_SETTINGS } from "./EditorSettings";
import EditorToolbar from "./EditorToolbar";
import { editorStateFromSong } from "./editor-state";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: () => null,
  useNavigate: () => vi.fn(),
  useRouter: () => ({}),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }));
vi.mock("src/web/hooks/use-is-online", () => ({ useIsOnline: () => true, getIsOnline: () => true }));
vi.mock("~/services/editor-service", () => ({ submitSongVersion: vi.fn(), generateSongIllustration: vi.fn() }));
vi.mock("./components/EditorHelp", () => ({ default: () => null }));
vi.mock("./components/SettingsDropdown", () => ({ default: () => null }));

const song = new SongData({ id: "song", versionId: "opened", title: "Song", artist: "Artist", chordpro: "Lyrics",
  externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" });
const user = { profile: { id: "user", isAdmin: false, isTrusted: false }, submissions: [] } as unknown as UserData;
const onAttemptSubmit = vi.fn();
let root: Root;
let container: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(submitSongVersion).mockRejectedValue(new Error("not needed here"));
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const render = (props: Partial<React.ComponentProps<typeof EditorToolbar>> = {}) => act(async () => root.render(withI18n(
  <QueryClientProvider client={new QueryClient()}>
    <EditorToolbar editorState={editorStateFromSong(song, "opened")} toolbarTop canBeSubmitted validationErrors={[]}
      onBackupAndInitialize={() => {}} onLoadBackup={() => {}} onSubmitSuccess={() => {}} onAttemptSubmit={onAttemptSubmit}
      onUploadClick={() => {}} userData={user} editorSettings={DEFAULT_EDITOR_SETTINGS} {...props} />
  </QueryClientProvider>,
)));
const pressSave = async () => {
  const event = new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true, cancelable: true });
  await act(async () => { document.body.dispatchEvent(event); });
  expect(event.defaultPrevented).toBe(true);
};

it.each([true, false])("asks before submitting a new song with Ctrl+S (add to favorites: %s)", async (favorite) => {
  await render();
  await pressSave();
  expect(onAttemptSubmit).toHaveBeenCalledOnce();
  expect(submitSongVersion).not.toHaveBeenCalled();
  const dialog = document.querySelector('[role="dialog"]')!;
  const checkbox = dialog.querySelector<HTMLButtonElement>('[role="checkbox"]')!;
  expect(checkbox.getAttribute("aria-checked")).toBe("true");
  if (!favorite) await act(async () => checkbox.click());
  await act(async () => [...dialog.querySelectorAll("button")].find((button) => button.textContent === "Submit")!.click());
  expect(submitSongVersion).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ title: "Song" }), undefined, expect.objectContaining({ addToFavorites: favorite }));
});

it("opens the save options of an existing song, and doesn't confirm them on a second Ctrl+S", async () => {
  await render({ songData: song, versionId: "opened" });
  await pressSave();
  expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  await pressSave();
  expect(onAttemptSubmit).toHaveBeenCalledOnce();
  expect(submitSongVersion).not.toHaveBeenCalled();
});

it("only reveals the invalid fields when the song can't be submitted", async () => {
  await render({ canBeSubmitted: false });
  await pressSave();
  expect(onAttemptSubmit).toHaveBeenCalledOnce();
  expect(submitSongVersion).not.toHaveBeenCalled();
});

it("does nothing under an open overlay or without a login", async () => {
  await render();
  const overlay = document.body.appendChild(document.createElement("div"));
  overlay.setAttribute("aria-modal", "true");
  await pressSave();
  overlay.remove();
  await render({ userData: null as unknown as UserData });
  await pressSave();
  expect(onAttemptSubmit).not.toHaveBeenCalled();
  expect(submitSongVersion).not.toHaveBeenCalled();
});
