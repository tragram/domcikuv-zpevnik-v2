/** Runs the commands of src/lib/contracts/dev-commands.ts for the /dev page. */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  DEV_COMMANDS,
  optionArgs,
  type CommandOptions,
  type CommandRun,
  type CommandsState,
  type DevCommand,
} from "../../src/lib/contracts/dev-commands";

const MAX_OUTPUT = 200_000;
/** Printed by the previews of yt:push and audio:apply. */
const SONGS_TO_UPDATE = /^Songs to update:\s+(\d+)/m;

/** A request that can't be carried out; the message is shown on the page. */
export class CommandRefused extends Error {}

type Preview = { songs: number; options: CommandOptions; fingerprint: string };

export type RunnerOptions = {
  root: string;
  commands?: readonly DevCommand[];
  start?: (command: DevCommand, args: string[]) => ChildProcess;
};

function startPnpm(root: string) {
  return (command: DevCommand, args: string[]) => {
    const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: "1", PYTHONUNBUFFERED: "1" };
    delete env.NODE_ENV; // Vite's "development" would leak into the tests
    // The shell finds pnpm.cmd on Windows. Everything in the line comes from
    // the command list; the only free value is a checked whole number.
    return spawn(["pnpm", "run", command.script, ...args].join(" "), {
      cwd: root,
      env,
      shell: true,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      detached: process.platform !== "win32", // own group, so Stop reaches its children
    });
  };
}

/** Ends a process and everything it started. */
function killTree(child: ChildProcess) {
  if (!child.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true });
    return;
  }
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill();
  }
}

export function createCommandRunner({ root, commands = DEV_COMMANDS, start = startPnpm(root) }: RunnerOptions) {
  const runs: Record<string, CommandRun> = {};
  const previews = new Map<string, Preview>();
  let active: { command: DevCommand; run: CommandRun; child: ChildProcess } | null = null;

  const find = (id: string) => {
    const command = commands.find((c) => c.id === id);
    if (!command) throw new CommandRefused("Unknown command.");
    return command;
  };

  function fingerprint(command: DevCommand) {
    const hash = createHash("sha256");
    for (const file of command.inputs ?? []) {
      const full = path.resolve(root, file);
      hash.update(`${file}\0`).update(fs.existsSync(full) ? fs.readFileSync(full) : "missing");
    }
    return hash.digest("hex");
  }

  /** The preview a production command relies on, unless its files changed since. */
  function validPreview(command: DevCommand): Preview | undefined {
    const preview = command.preview ? previews.get(command.preview) : undefined;
    if (!preview || preview.songs === 0) return undefined;
    return preview.fingerprint === fingerprint(find(command.preview!)) ? preview : undefined;
  }

  function run(id: string, requested: CommandOptions = {}): void {
    const command = find(id);
    if (command.kind === "manual") throw new CommandRefused("This one has to be run in a terminal.");
    if (active) throw new CommandRefused(`${active.command.id} is still running.`);

    let options = requested;
    if (command.kind === "production") {
      const preview = validPreview(command);
      if (!preview) throw new CommandRefused("Run the preview first; it's missing or out of date.");
      options = preview.options;
    }
    let args: string[];
    try {
      const allowed = command.preview ? find(command.preview) : command;
      args = [...(command.args ?? []), ...optionArgs(allowed, options)];
    } catch (error) {
      throw new CommandRefused((error as Error).message);
    }

    const isPreview = commands.some((c) => c.preview === id);
    const before = isPreview ? fingerprint(command) : "";
    if (isPreview) previews.delete(id);
    if (command.preview) previews.delete(command.preview); // one push per preview

    const state: CommandRun = { id, status: "running", output: "", startedAt: Date.now() };
    runs[id] = state;
    const child = start(command, args);
    const current = { command, run: state, child };
    active = current;

    const append = (text: string) => {
      state.output = (state.output + text).slice(-MAX_OUTPUT);
    };
    child.stdout?.setEncoding("utf8").on("data", append);
    child.stderr?.setEncoding("utf8").on("data", append);
    const finish = (status: "done" | "failed") => {
      if (active !== current) return;
      active = null;
      if (state.status === "running") state.status = status;
      state.finishedAt = Date.now();
      // Files changed while it ran: what it showed may not be what gets pushed.
      if (isPreview && state.status === "done" && fingerprint(command) === before) {
        previews.set(id, { songs: Number(SONGS_TO_UPDATE.exec(state.output)?.[1] ?? 0), options, fingerprint: before });
      }
    };
    child.on("error", (error) => {
      append(`\nCouldn't start: ${error.message}\n`);
      finish("failed");
    });
    child.on("close", (code) => finish(code === 0 ? "done" : "failed"));
  }

  function stop(): void {
    if (!active) return;
    if (active.command.kind === "production") {
      throw new CommandRefused("A push to production can't be stopped halfway.");
    }
    active.run.status = "stopped";
    killTree(active.child);
  }

  return {
    run,
    stop,
    reviewLocked: () => !!active?.command.locksReview,
    state(): CommandsState {
      const ready: CommandsState["ready"] = {};
      for (const command of commands) {
        const preview = command.kind === "production" ? validPreview(command) : undefined;
        if (preview) ready[command.id] = { songs: preview.songs, options: preview.options };
      }
      return { running: active?.command.id ?? null, runs, ready, reviewLocked: !!active?.command.locksReview };
    },
    /** The dev server is quitting. A push is left to finish by itself. */
    shutdown() {
      if (active && active.command.kind !== "production") killTree(active.child);
    },
  };
}

export type CommandRunner = ReturnType<typeof createCommandRunner>;
