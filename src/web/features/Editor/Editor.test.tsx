// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiException } from "src/lib/contracts/jsend";
import { SongData } from "src/lib/songData";
import { withI18n } from "~/lib/test-i18n";
import { autofillChordpro, reviewSheet } from "~/services/editor-service";
import Editor from "./Editor";
import { transposeDraft } from "./transpose-draft";

type Actions = {
  ref: { current: unknown };
  onTranspose: (steps: 1 | -1) => void;
  features: { id: string; isEnabled: boolean }[];
  onExecuteFeature: (feature: { id: string }) => Promise<void>;
  canBeSubmitted: boolean;
  onLoadBackup: () => void;
  onBackupAndInitialize: () => void;
  pendingAiEdit: unknown;
  onAcceptAiEdit: (content: string) => void;
  updateMetadata: (field: string, value: string) => void;
  setEditorContent: (content: string) => void;
  onSubmitSuccess: (saved: { songId: string; versionId: string; pending: boolean }) => void;
};
const actions = vi.hoisted(() => ({}) as Actions);
const viewer = vi.hoisted(() => ({ userData: null as null | { profile: { isAdmin: boolean } } }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn(), dismiss: vi.fn() } }));
vi.mock("src/web/hooks/use-user-data", () => ({ useUserData: () => viewer }));
vi.mock("src/web/hooks/use-is-online", () => ({ useIsOnline: () => true, getIsOnline: () => true }));
vi.mock("~/services/editor-service", () => ({ autofillChordpro: vi.fn(), reviewSheet: vi.fn() }));
vi.mock("./transpose-draft", () => ({ transposeDraft: vi.fn() }));
vi.mock("./MetadataEditor", () => ({ default: (props: Actions) => { Object.assign(actions, props); return null; } }));
vi.mock("./EditorToolbar", () => ({ default: (props: Actions) => { Object.assign(actions, props); return null; } }));
vi.mock("./ContentEditor", () => ({ default: (props: Actions) => { Object.assign(actions, props); return null; } }));
vi.mock("./Preview", () => ({ default: () => null }));

let root: Root;
let container: HTMLElement;
beforeEach(async () => {
  viewer.userData = null;
  window.history.replaceState(null, "");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(console, "error").mockImplementation(() => {});
  container = document.createElement("div");
  root = createRoot(container);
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

it.each([true, false])("offers the way back to the dashboard after saving only to admins (admin: %s)", (isAdmin) => {
  viewer.userData = { profile: { isAdmin } };
  act(() => actions.onSubmitSuccess({ songId: "song", versionId: "version", pending: false }));
  expect(container.textContent).toContain("Song saved");
  expect(!!container.querySelector('a[href="/admin"]')).toBe(isAdmin);
});

const type = (chordpro: string) => act(() => actions.updateMetadata("chordpro", chordpro));
const isOffered = (id: string) => actions.features.find((feature) => feature.id === id)?.isEnabled;

it("can convert a Czech sheet with chords above the text", () => {
  type("Ami     Emi\nPrvní řádek\nDmi     Hmi\nDruhý řádek");
  expect(isOffered("convert_to_chordpro")).toBe(true);
  type("Jen text\nbez akordů");
  expect(isOffered("convert_to_chordpro")).toBe(false);
});

it("tidies up the converted sheet like an import", async () => {
  const replaceContentWithUndo = vi.fn();
  actions.ref.current = { replaceContentWithUndo };
  const chorus = "R: Ami     Emi\nPrvní,druhý řádek";
  type(`${chorus}\n\n${chorus}`);
  await act(() => actions.onExecuteFeature({ id: "convert_to_chordpro" }));
  const [converted] = replaceContentWithUndo.mock.calls[0];
  expect(converted).toContain(", ");
  expect(converted).toMatch(/^\{start_of_chorus\}\n[^{]*\{end_of_chorus\}\n\n\{chorus\}$/);
});

it("recognises missing chords in a sheet that only has chords on H", async () => {
  viewer.userData = { profile: { isAdmin: true } };
  await act(async () => root.render(withI18n(<Editor key="admin" />)));
  type("{start_of_verse}\n[Hm]Text\n{end_of_verse}\n{start_of_verse}\nText\n{end_of_verse}");
  expect(isOffered("autofill_chords")).toBe(true);
});

it("offers tidying up only to admins", async () => {
  const text = "{start_of_verse: 1}\n[C]Text\n{end_of_verse}";
  viewer.userData = { profile: { isAdmin: false } };
  await act(async () => root.render(withI18n(<Editor key="user" />)));
  type(text);
  expect(isOffered("review_sheet")).toBeUndefined();
  viewer.userData = { profile: { isAdmin: true } };
  await act(async () => root.render(withI18n(<Editor key="admin" />)));
  expect(isOffered("review_sheet")).toBe(true);
});

it("shows the tidied sheet for review and uses it only once accepted", async () => {
  const draft = () => JSON.parse(localStorage.getItem("editor/state") ?? "null").chordpro;
  const original = "{start_of_verse: 1}\n[C]Text\n{end_of_verse}";
  const tidied = "{start_of_verse}\n[C]Text\n{end_of_verse}";
  type(original);
  act(() => actions.updateMetadata("language", "finnish"));
  vi.mocked(reviewSheet).mockResolvedValueOnce({ chordpro: tidied.replace("[C]T", "T[C]"), notes: [] });
  await act(() => actions.onExecuteFeature({ id: "review_sheet" }));
  expect(reviewSheet).toHaveBeenCalledWith(tidied); // the exact rules come first, and again after the AI
  expect(actions.pendingAiEdit).toEqual({ originalContent: original, newContent: tidied, notes: [], language: "finnish" });
  expect(draft()).toBe(original);
  act(() => actions.onAcceptAiEdit(tidied));
  expect(draft()).toBe(tidied);
  expect(actions.pendingAiEdit).toBeNull();

  vi.mocked(reviewSheet).mockResolvedValueOnce({ chordpro: tidied, notes: [] });
  await act(() => actions.onExecuteFeature({ id: "review_sheet" }));
  expect(toast.info).toHaveBeenCalledWith("The AI found nothing to tidy up.");
});

it("offers to convert a pasted English sheet, once", () => {
  const draft = () => JSON.parse(localStorage.getItem("editor/state") ?? "null");
  type("[F]Czech [B]sheet [C]");
  expect(toast.info).not.toHaveBeenCalled();

  type("{key: Bm}\n[G]English [D]sheet [Bm]");
  expect(toast.info).toHaveBeenCalledOnce();
  const { action } = vi.mocked(toast.info).mock.calls[0][1] as unknown as { action: { onClick: () => void } };
  act(() => action.onClick());
  expect(draft()).toMatchObject({ chordpro: "{key: Hm}\n[G]English [D]sheet [Hm]", key: "Hm" });
  expect(toast.info).toHaveBeenCalledOnce();
  expect(toast.dismiss).toHaveBeenCalled();
  expect(isOffered("convert_english_chords")).toBe(false);
});

it("still knows after a reload whether anything was changed", async () => {
  viewer.userData = { profile: { isAdmin: false } };
  const song = new SongData({ id: "song", versionId: "v", title: "Song", artist: "Artist", chordpro: "[C]Text", capo: 2,
    language: "czech", publishedVersionIds: ["v"], externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" });
  const reload = (key: string) => act(async () => root.render(withI18n(<Editor key={key} songData={song} />)));
  await reload("first");
  expect(actions.canBeSubmitted).toBe(false);
  act(() => actions.updateMetadata("title", "Changed"));
  await reload("second");
  expect(actions.canBeSubmitted).toBe(true);
  act(() => actions.updateMetadata("title", "Song"));
  act(() => actions.updateMetadata("capo", "2"));
  await reload("third");
  expect(actions.canBeSubmitted).toBe(false);
});

const CZECH = "{start_of_verse}\n[C]Řekni mi\n{end_of_verse}\n" + "něco dalšího ".repeat(20);
const ENGLISH = "when you would be with me ".repeat(8);
const language = () => JSON.parse(localStorage.getItem("editor/state")!).language;

it("guesses the language of a new song once there is enough text, and follows the text", () => {
  act(() => actions.setEditorContent("[C]Řekni mi"));
  expect(language()).toBe("other");
  act(() => actions.setEditorContent(CZECH));
  expect(language()).toBe("czech");
  act(() => actions.setEditorContent(ENGLISH));
  expect(language()).toBe("english");
});

it.each(["other", "czech", "finnish"])("never replaces a language chosen by a person: %s", async (chosen) => {
  act(() => actions.setEditorContent(CZECH));
  act(() => actions.updateMetadata("language", chosen));
  act(() => actions.setEditorContent(ENGLISH));
  expect(language()).toBe(chosen);
  await act(async () => root.render(withI18n(<Editor key="reload" />)));
  act(() => actions.setEditorContent(ENGLISH + ENGLISH));
  expect(language()).toBe(chosen);
});

it("keeps the language written in the sheet", () => {
  act(() => actions.setEditorContent("{language: finnish}\n" + ENGLISH));
  act(() => actions.setEditorContent(ENGLISH));
  expect(language()).toBe("finnish");
});

it("doesn't guess the language of a song that already exists", async () => {
  const song = new SongData({ id: "song", versionId: "v", title: "Song", artist: "Artist", chordpro: "[C]Text",
    language: "other", publishedVersionIds: ["v"], externalSource: null, createdAt: "2026-01-01", updatedAt: "2026-01-01" });
  await act(async () => root.render(withI18n(<Editor key="existing" songData={song} />)));
  act(() => actions.setEditorContent(ENGLISH));
  expect(JSON.parse(localStorage.getItem("editor/state/song/unversioned")!).language).toBe("other");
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

it("takes all metadata from an uploaded sheet and keeps what the file leaves empty", async () => {
  const draft = () => JSON.parse(localStorage.getItem("editor/state") ?? "null");
  act(() => actions.updateMetadata("artist", "Artist"));
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const file = new File(["{title: Song}\n{artist: }\n{range: c1-g2}\n{startMelody: c1}\n{language: czech}\n\n[C]Text"], "song.pro");
  Object.defineProperty(input, "files", { value: [file] });
  act(() => void input.dispatchEvent(new Event("change", { bubbles: true })));
  await vi.waitFor(() => expect(draft()).toMatchObject({
    title: "Song", artist: "Artist", range: "c1-g2", startMelody: "c1", language: "czech", chordpro: "[C]Text",
  }));
});
