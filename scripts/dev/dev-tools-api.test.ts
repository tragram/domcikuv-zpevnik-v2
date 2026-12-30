import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mergeItem } from "../youtube-backfill/common";
import { CommandRefused, type CommandRunner } from "./command-runner";
import { devTools } from "./dev-tools";
import { assertLocal, createDevToolsApi } from "./dev-tools-api";

let folder: string;
let reviewFile: string;
let cssFile: string;
let server: http.Server;
let base: string;
let locked: boolean;
const run = vi.fn();
const CSS = ":root,\r\nbody {\r\n  --a: red; /* kept */\r\n}\r\n\r\n.dark,\r\n.dark body {\r\n  --a: blue;\r\n}\r\n";
const state = { running: null, runs: {}, ready: {}, reviewLocked: false };
const runner = { run, stop: vi.fn(), state: () => state, reviewLocked: () => locked, shutdown() {} } as CommandRunner;

beforeEach(async () => {
  locked = false;
  run.mockReset();
  folder = fs.mkdtempSync(path.join(os.tmpdir(), "song-review-"));
  reviewFile = path.join(folder, "review.json");
  const item = mergeItem(undefined, {
    songId: "s1", title: "Song", artist: "Artist", youtubeId: null, key: "G", capo: null, tempo: null, timeSignature: null,
  });
  fs.writeFileSync(reviewFile, JSON.stringify({ generatedAt: "", items: [item] }));
  cssFile = path.join(folder, "main.css");
  fs.writeFileSync(cssFile, CSS);
  server = http.createServer(createDevToolsApi({ runner, reviewFile, cssFile }));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(folder, { recursive: true, force: true });
});

const post = (url: string, body: unknown, headers: Record<string, string> = { "Content-Type": "application/json" }) =>
  fetch(base + url, { method: "POST", headers, body: JSON.stringify(body) });
const stored = () => JSON.parse(fs.readFileSync(reviewFile, "utf8")).items[0];

it("only exists in the dev server", () => {
  expect(devTools().apply).toBe("serve");
});

it("lists songs and saves an edit to the review file", async () => {
  expect(await (await fetch(`${base}/song-review`)).json()).toMatchObject({ items: [{ songId: "s1", key: "G", audio: null }] });
  const response = await post("/song-review", { songId: "s1", field: "tempo", saved: true, value: "120" });
  expect(await response.json()).toMatchObject({ item: { tempo: "120", tempoSaved: true } });
  expect(stored()).toMatchObject({ tempo: "120", tempoSaved: true });
  expect(stored()).not.toHaveProperty("audio");
});

it("explains why an edit is refused and leaves the file alone", async () => {
  const before = fs.readFileSync(reviewFile, "utf8");
  const bad = await post("/song-review", { songId: "s1", field: "tempo", saved: true, value: "9" });
  expect([bad.status, await bad.json()]).toEqual([400, { error: "Tempo must be between 20 and 400 BPM." }]);
  expect((await post("/song-review", { songId: "s1", field: "title", saved: true, value: "x" })).status).toBe(400);
  expect((await post("/song-review", { songId: "nope", field: "tempo", saved: true, value: "99" })).status).toBe(404);
  expect(fs.readFileSync(reviewFile, "utf8")).toBe(before);
});

it("saves only the edited declarations to main.css", async () => {
  const edits = [
    { block: ".dark,.dark body", name: "--a", value: "oklch(from var(--brand) 0.2 0.04 calc(h - 30))" },
    { block: ":root,body", name: "--b", value: "green" },
  ];
  expect((await post("/main-css", { edits })).status).toBe(200);
  expect(fs.readFileSync(cssFile, "utf8")).toBe(
    CSS.replace("blue", edits[0].value).replace("/* kept */\r\n", "/* kept */\r\n  --b: green;\r\n"),
  );
});

it("refuses edits that are not a single value in a theme block, or have no block", async () => {
  const save = async (edit: object) =>
    (await post("/main-css", { edits: [{ block: ":root,body", name: "--a", value: "x", ...edit }] })).status;
  expect(await save({ value: "red; } body { color: red" })).toBe(400);
  expect(await save({ value: "red /* " })).toBe(400);
  expect(await save({ value: " " })).toBe(400);
  expect(await save({ name: "color" })).toBe(400);
  expect(await save({ block: "p" })).toBe(400);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await save({ block: ":root" })).toBe(500);
  log.mockRestore();
  expect(fs.readFileSync(cssFile, "utf8")).toBe(CSS);
});

it("refuses to save while a command rewrites the file", async () => {
  locked = true;
  expect((await post("/song-review", { songId: "s1", field: "tempo", saved: true, value: "120" })).status).toBe(409);
  expect(stored().tempo).toBeNull();
});

it("refuses other websites, other devices and plain forms", async () => {
  const edit = { songId: "s1", field: "tempo", saved: true, value: "120" };
  expect((await post("/song-review", edit, { "Content-Type": "text/plain" })).status).toBe(415);
  expect((await post("/song-review", edit, { "Content-Type": "application/json", Origin: "https://evil.test" })).status).toBe(403);
  expect((await post("/commands/run", { id: "lint" }, { "Content-Type": "text/plain" })).status).toBe(415);
  const request = (remoteAddress: string, host: string) =>
    ({ method: "GET", headers: { host }, socket: { remoteAddress } }) as Parameters<typeof assertLocal>[0];
  expect(() => assertLocal(request("127.0.0.1", "localhost:5173"))).not.toThrow();
  expect(() => assertLocal(request("192.168.1.20", "localhost:5173"))).toThrow();
  expect(() => assertLocal(request("127.0.0.1", "evil.test:5173"))).toThrow();
  expect(stored().tempo).toBeNull();
  expect(run).not.toHaveBeenCalled();
});

it("runs commands by id, but not on the real review file while a copy is used", async () => {
  expect((await post("/commands/run", { id: "lint" })).status).toBe(200);
  expect(run).toHaveBeenCalledWith("lint", {});
  expect((await post("/commands/run", { id: "yt:fetch" })).status).toBe(409);
  expect((await post("/commands/run", { id: "lint", options: { x: "a & b" } })).status).toBe(400);
  run.mockImplementation(() => { throw new CommandRefused("lint is still running."); });
  const busy = await post("/commands/run", { id: "lint" });
  expect([busy.status, await busy.json()]).toEqual([409, { error: "lint is still running." }]);
});
