/**
 * The local side of /dev: reads and writes the review file and runs commands.
 * The Worker can do neither, so the dev server answers these itself
 * (dev-tools.ts). Nothing of it exists in a build.
 *
 *   GET  /__dev/song-review         all songs with what the audio analysis found
 *   POST /__dev/song-review         { songId, ...ReviewEdit }
 *   POST /__dev/main-css            { edits: CssEdit[] }, only those declarations change
 *   GET  /__dev/commands            CommandsState
 *   POST /__dev/commands/run        { id, options }
 *   POST /__dev/commands/stop       {}
 */
import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { BACKFILL_FIELDS, type BackfillItem, type ReviewItem } from "../../src/lib/contracts/song-review";
import { patchCss, THEME_BLOCK } from "../../src/lib/contracts/theme-css";
import { audioInfo, loadAudioContext } from "../youtube-backfill/audio-info";
import { loadData, saveData } from "../youtube-backfill/common";
import { applyEdit, InvalidEdit } from "../youtube-backfill/review";
import { CommandRefused, createCommandRunner, type CommandRunner } from "./command-runner";

const MAX_BODY = 100_000;
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

const field = z.enum(BACKFILL_FIELDS as [string, ...string[]]);
const editSchema = z.union([
  z.object({ songId: z.string(), field, saved: z.literal(true), value: z.string().nullable() }),
  z.object({ songId: z.string(), field, saved: z.literal(false) }),
  z.object({ songId: z.string(), field: z.literal("keyChecked"), saved: z.boolean() }),
]);
const cssSchema = z.object({
  edits: z.array(z.object({
    block: z.enum(Object.values(THEME_BLOCK) as [string, ...string[]]),
    name: z.string().regex(/^--[\w-]+$/),
    // One value: nothing that could end the declaration or open a comment.
    value: z.string().trim().min(1).regex(/^(?!.*\/\*)[^;{}\r\n]+$/),
  })).min(1),
});
const runSchema = z.object({
  id: z.string(),
  options: z.record(z.string(), z.union([z.literal(true), z.number()])).default({}),
});

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/**
 * Only pages of this dev server, opened on this computer: not other devices
 * (`vite --host`), and not other websites open in the same browser.
 */
export function assertLocal(req: Pick<IncomingMessage, "method" | "headers" | "socket">) {
  const host = req.headers.host ?? "";
  const hostname = host.replace(/:\d+$/, "");
  if (!LOOPBACK.has(req.socket.remoteAddress ?? "") || !["localhost", "127.0.0.1", "[::1]"].includes(hostname)) {
    throw new HttpError(403, "The dev tools only work on the computer that runs the dev server.");
  }
  const { origin } = req.headers;
  if (origin && origin !== `http://${host}` && origin !== `https://${host}`) {
    throw new HttpError(403, "Requests from other websites are refused.");
  }
  if (req.method === "POST" && !/^application\/json\b/.test(req.headers["content-type"] ?? "")) {
    throw new HttpError(415, "Send JSON.");
  }
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let raw = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > MAX_BODY) throw new HttpError(413, "Request too large.");
  }
  return JSON.parse(raw);
}

// The dev server restarts when its config changes, and this module is loaded
// again when it's edited; a running command and its output must survive both.
const shared = globalThis as { __devCommandRunner?: CommandRunner };
function sharedRunner(): CommandRunner {
  if (!shared.__devCommandRunner) {
    const runner = createCommandRunner({ root: process.cwd() });
    shared.__devCommandRunner = runner;
    process.once("exit", () => runner.shutdown());
  }
  return shared.__devCommandRunner;
}

export type DevToolsApiOptions = {
  runner?: CommandRunner;
  /** Another review file, for trying things out without touching the real one. */
  reviewFile?: string;
  cssFile?: string;
};

export function createDevToolsApi({ runner = sharedRunner(), reviewFile, cssFile = "src/web/main.css" }: DevToolsApiOptions = {}) {
  const load = () => {
    const data = loadData(reviewFile);
    if (!data) throw new HttpError(404, "There is no review file yet. Run yt:fetch first.");
    return data;
  };
  const withAudio = (item: BackfillItem, context: ReturnType<typeof loadAudioContext>): ReviewItem => ({
    ...item,
    audio: audioInfo(item.songId, item.youtubeId ?? item.dbYoutubeId, context, item),
  });

  async function respond(req: IncomingMessage): Promise<unknown> {
    assertLocal(req);
    const route = `${req.method} ${req.url?.split("?")[0]}`;
    switch (route) {
      case "GET /song-review": {
        const context = loadAudioContext();
        return { items: load().items.map((item) => withAudio(item, context)) };
      }
      case "POST /song-review": {
        const { songId, ...edit } = editSchema.parse(await readJson(req));
        // Checked after the last await, so no command can start in between.
        if (runner.reviewLocked()) throw new HttpError(409, "A command is updating the review file. Save again when it's done.");
        const data = load();
        const item = data.items.find((i) => i.songId === songId);
        if (!item) throw new HttpError(404, "This song isn't in the review file.");
        applyEdit(item, edit as Parameters<typeof applyEdit>[1]);
        saveData(data, reviewFile);
        return { item: withAudio(item, loadAudioContext()) };
      }
      case "POST /main-css": {
        const { edits } = cssSchema.parse(await readJson(req));
        fs.writeFileSync(cssFile, patchCss(fs.readFileSync(cssFile, "utf8"), edits));
        return {};
      }
      case "GET /commands":
        return runner.state();
      case "POST /commands/run": {
        const { id, options } = runSchema.parse(await readJson(req));
        // The scripts only know the real review file.
        if (reviewFile && id.startsWith("yt:")) throw new HttpError(409, "Not available while SONG_REVIEW_FILE is set.");
        runner.run(id, options);
        return runner.state();
      }
      case "POST /commands/stop":
        runner.stop();
        return runner.state();
      default:
        throw new HttpError(404, "Unknown dev tools address.");
    }
  }

  return async (req: IncomingMessage, res: ServerResponse) => {
    let status = 200;
    let body: unknown;
    try {
      body = await respond(req);
    } catch (error) {
      status =
        error instanceof HttpError ? error.status
        : error instanceof CommandRefused ? 409
        : error instanceof InvalidEdit || error instanceof z.ZodError || error instanceof SyntaxError ? 400
        : 500;
      if (status === 500) console.error("Dev tools:", error);
      body = { error: error instanceof z.ZodError ? "Invalid request." : (error as Error).message };
    }
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  };
}
