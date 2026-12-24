// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiException } from "src/lib/contracts/jsend";
import { withI18n } from "~/lib/test-i18n";
import { autofillChordpro } from "~/services/editor-service";
import Editor from "./Editor";
import { transposeDraft } from "./transpose-draft";

type Actions = {
  onTranspose: (steps: 1 | -1) => void;
  onExecuteFeature: (feature: { id: string }) => Promise<void>;
  onLoadBackup: () => void;
  onBackupAndInitialize: () => void;
  updateMetadata: (field: string, value: string) => void;
};
const actions = vi.hoisted(() => ({}) as Actions);
vi.mock("sonner", () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }));
vi.mock("src/web/hooks/use-user-data", () => ({ useUserData: () => ({ userData: null }) }));
vi.mock("src/web/hooks/use-is-online", () => ({ useIsOnline: () => true, getIsOnline: () => true }));
vi.mock("~/services/editor-service", () => ({ autofillChordpro: vi.fn() }));
vi.mock("./transpose-draft", () => ({ transposeDraft: vi.fn() }));
vi.mock("./MetadataEditor", () => ({ default: (props: Actions) => { Object.assign(actions, props); return null; } }));
vi.mock("./EditorToolbar", () => ({ default: (props: Actions) => { Object.assign(actions, props); return null; } }));
vi.mock("./ContentEditor", () => ({ default: () => null }));
vi.mock("./Preview", () => ({ default: () => null }));

let root: Root;
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(console, "error").mockImplementation(() => {});
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(withI18n(<Editor />)));
});
afterEach(async () => {
  await act(async () => root.unmount());
  localStorage.clear();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("says that transposing failed", () => {
  vi.mocked(transposeDraft).mockImplementation(() => { throw new Error("Unknown chord X"); });
  act(() => actions.onTranspose(1));
  expect(toast.error).toHaveBeenCalledWith("Couldn’t transpose the song", { description: "Unknown chord X" });
});

it("says that the AI autofill failed, or had nothing to add", async () => {
  vi.mocked(autofillChordpro).mockRejectedValueOnce(new ApiException("OpenAI could not complete the request (429)", 502));
  await act(() => actions.onExecuteFeature({ id: "autofill_chords" }));
  expect(toast.error).toHaveBeenCalledWith("Couldn’t fill in the missing chords", {
    description: "OpenAI could not complete the request (429)",
  });

  vi.mocked(autofillChordpro).mockImplementationOnce(async (content) => content);
  await act(() => actions.onExecuteFeature({ id: "autofill_chords" }));
  expect(toast.info).toHaveBeenCalledWith("The AI found no chords to add.");
});

it("says that there is no backup to bring back", () => {
  act(() => actions.onLoadBackup());
  expect(toast.info).toHaveBeenCalledWith("There’s nothing to bring back.");
});

it("leaves no draft behind after clearing, and can bring it back", () => {
  const draft = () => JSON.parse(localStorage.getItem("editor/state") ?? "null");
  act(() => actions.updateMetadata("title", "My song"));
  expect(draft()).toMatchObject({ title: "My song" });
  act(() => actions.onBackupAndInitialize());
  expect(draft()).toBeNull();
  act(() => actions.onLoadBackup());
  expect(draft()).toMatchObject({ title: "My song" });
});
