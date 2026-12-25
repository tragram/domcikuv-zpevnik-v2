// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReviewItem } from "src/lib/contracts/song-review";
import { withI18n } from "~/lib/test-i18n";
import type { Commands } from "../commands/useCommands";
import type { ReviewView } from "./review-rules";
import { SongReview } from "./SongReview";

const song: ReviewItem = {
  songId: "s1", title: "Song", artist: "Artist", candidate: null, searched: false,
  dbYoutubeId: null, dbKey: "G", dbCapo: null, dbTempo: null, dbTimeSignature: null,
  youtubeId: null, youtubeSaved: false, key: "G", keySaved: false, capo: null, capoSaved: false,
  tempo: null, tempoSaved: false, timeSignature: null, timeSignatureSaved: false,
  audio: { detected: { bpm: 100, timeSignature: "4/4", key: "A", keyCheck: "recording +2 st", matchingCapo: 2 } },
};

let root: Root;
let container: HTMLDivElement;
let posts: Record<string, unknown>[];
let reply: (body: Record<string, unknown>) => { status?: number; body: unknown };
let reviewLocked: boolean;

const render = async (view: ReviewView = "tempo") => {
  const commands = {
    state: { running: reviewLocked ? "yt:fetch" : null, runs: {}, ready: {}, reviewLocked },
    error: null, refresh: vi.fn(async () => {}), run: vi.fn(async () => {}), stop: vi.fn(async () => {}), reviewChangedAt: 0,
  } as Commands;
  await act(async () => root.render(withI18n(<SongReview view={view} commands={commands} />)));
};
const card = () => container.querySelector<HTMLElement>('li[aria-label="Artist: Song"]')!;
const input = (label: string) =>
  [...card().querySelectorAll("label")].find((l) => l.textContent === label)!.querySelector("input")!;
const button = (text: string, within: HTMLElement = card()) =>
  [...within.querySelectorAll("button")].find((b) => b.textContent!.startsWith(text))!;
const type = (label: string, value: string) =>
  act(async () => {
    const el = input(label);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const click = (el: HTMLElement) => act(async () => el.click());

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  posts = [];
  reviewLocked = false;
  let item = song;
  reply = ({ field, value }) => {
    item = { ...item, [field as string]: value, [`${field}Saved`]: true };
    return { body: { item } };
  };
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (!init) return Response.json({ items: [song] });
    const body = JSON.parse(init.body as string);
    posts.push(body);
    const answer = reply(body);
    return Response.json(answer.body, { status: answer.status });
  });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("keeps other unsaved edits after a save, and the song in the list", async () => {
  await render();
  await type("Time", "3/4");
  await type("Tempo", "96");
  await act(async () => input("Tempo").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  expect(posts).toEqual([{ songId: "s1", field: "tempo", saved: true, value: "96" }]);
  expect(input("Time").value).toBe("3/4");
  expect(card().textContent).toContain("✓ saved 96");
  expect(card().textContent).toContain("not saved");
  // It moved to "done", but only leaves this list when another one is opened.
  expect(button("done", container).textContent).toBe("done 1");
  await click(button("done", container));
  expect(card()).toBeTruthy();
  await click(button("listen", container));
  expect(card()).toBeNull();
});

it("saves the suggested tempo and time with one click", async () => {
  await render();
  await click(button("Save tempo + time"));
  expect(posts.map((p) => [p.field, p.value])).toEqual([["tempo", "100"], ["timeSignature", "4/4"]]);
});

it("shows why a save was refused and keeps what was typed", async () => {
  await render();
  reply = () => ({ status: 400, body: { error: "Tempo must be between 20 and 400 BPM." } });
  await type("Tempo", "9");
  await click(button("Save tempo + time"));
  expect(card().querySelector('[role="alert"]')!.textContent).toBe("Tempo must be between 20 and 400 BPM.");
  expect(input("Tempo").value).toBe("9");
  expect(posts).toHaveLength(1);
});

it("doesn't save while a command rewrites the review file", async () => {
  reviewLocked = true;
  await render();
  expect(button("Save tempo + time").disabled).toBe(true);
  await act(async () => input("Tempo").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  expect(posts).toEqual([]);
});

it("offers the matching capo and marks a key as fine", async () => {
  await render("keys");
  await click(button("capo 2 matches"));
  expect(input("Capo").value).toBe("2");
  expect(posts).toEqual([]);
  reply = () => ({ body: { item: { ...song, keyCheckedFor: "G|0" } } });
  await click(button("Fine as is"));
  expect(posts).toEqual([{ songId: "s1", field: "keyChecked", saved: true }]);
  expect(card().textContent).toContain("done");
  expect(input("Capo").value).toBe("2");
});
