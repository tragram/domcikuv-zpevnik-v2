import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { commandLine, DEV_COMMANDS, findCommand, optionArgs, type DevCommand } from "../../src/lib/contracts/dev-commands";
import packageJson from "../../package.json";
import { createCommandRunner } from "./command-runner";

const base = { group: "Checks", summary: "" } as const;
const COMMANDS: DevCommand[] = [
  { ...base, id: "preview", script: "p", kind: "run", inputs: ["data.txt"], options: [{ name: "only", label: "", args: ["--only"] }] },
  { ...base, id: "apply", script: "p", args: ["--apply"], kind: "production", preview: "preview", locksReview: true },
  { ...base, id: "long", script: "l", kind: "run", locksReview: true },
  { ...base, id: "deploy", script: "d", kind: "manual" },
];

let root: string;
let started: string[][];
/** What the fake commands do, as Node code. */
let code: Record<string, string>;

const create = () =>
  createCommandRunner({
    root,
    commands: COMMANDS,
    start: (command, args) => {
      started.push([command.id, ...args]);
      return spawn(process.execPath, ["-e", code[command.id] ?? ""], { stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
    },
  });
const finished = (runner: ReturnType<typeof create>) =>
  vi.waitFor(() => expect(runner.state().running).toBeNull(), { timeout: 10_000 });

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "dev-commands-"));
  fs.writeFileSync(path.join(root, "data.txt"), "a");
  started = [];
  code = { preview: "console.log('Songs to update:     7')", long: "setInterval(() => {}, 1000)" };
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe("the command list", () => {
  it("explains every package.json command, and nothing else", () => {
    expect(new Set(DEV_COMMANDS.map((c) => c.script))).toEqual(new Set(Object.keys(packageJson.scripts)));
    expect(new Set(DEV_COMMANDS.map((c) => c.id)).size).toBe(DEV_COMMANDS.length);
  });

  it("never runs a production write without a preview", () => {
    for (const command of DEV_COMMANDS) {
      if (command.args?.includes("--apply")) expect(command).toMatchObject({ kind: "production" });
      if (command.kind === "production") expect(findCommand(command.preview!)?.inputs?.length).toBeGreaterThan(0);
      if (/deploy|remote|restore|migrate|seed|init/.test(command.script)) expect(command.kind).toBe("manual");
    }
  });

  it("only builds arguments from known options", () => {
    const analyze = findCommand("audio:analyze")!;
    expect(optionArgs(analyze, { limit: 5, retryErrors: true })).toEqual(["--limit", "5", "--retry-errors"]);
    expect(() => optionArgs(analyze, { limit: 1.5 })).toThrow();
    expect(() => optionArgs(analyze, { limit: "5 & calc" as unknown as number })).toThrow();
    expect(() => optionArgs(analyze, { other: true })).toThrow();
    expect(commandLine(findCommand("yt:push:apply")!)).toBe("pnpm run yt:push --apply");
  });
});

describe("running commands", () => {
  it("keeps the output and the result", async () => {
    const runner = create();
    runner.run("preview", { only: true });
    await finished(runner);
    expect(started).toEqual([["preview", "--only"]]);
    expect(runner.state().runs.preview).toMatchObject({ status: "done", output: "Songs to update:     7\n" });

    code.preview = "console.error('broken'); process.exit(1)";
    runner.run("preview");
    await finished(runner);
    expect(runner.state().runs.preview).toMatchObject({ status: "failed", output: "broken\n" });
    expect(runner.state().ready).toEqual({});
  });

  it("refuses unknown and manual commands, and unknown options", () => {
    const runner = create();
    expect(() => runner.run("rm")).toThrow(/Unknown/);
    expect(() => runner.run("deploy")).toThrow(/terminal/);
    expect(() => runner.run("preview", { all: true })).toThrow(/no option/);
    expect(started).toEqual([]);
  });

  it("runs one at a time, blocks saving meanwhile, and stops everything it started", async () => {
    const child = path.join(root, "child.pid").replaceAll("\\", "/");
    code.long = `
      const c = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"]);
      require("node:fs").writeFileSync(${JSON.stringify(child)}, String(c.pid));
      setInterval(() => {}, 1000);`;
    const runner = create();
    runner.run("long");
    await vi.waitFor(() => expect(fs.readFileSync(child, "utf8")).toMatch(/^\d+$/), { timeout: 10_000 });
    expect(runner.reviewLocked()).toBe(true);
    expect(() => runner.run("preview")).toThrow(/still running/);

    runner.stop();
    await finished(runner);
    expect(runner.state().runs.long.status).toBe("stopped");
    expect(runner.reviewLocked()).toBe(false);
    const pid = Number(fs.readFileSync(child, "utf8"));
    await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), { timeout: 5000 });
  }, 30_000);
});

describe("writing to production", () => {
  it("needs a preview, repeats its options, and uses it only once", async () => {
    const runner = create();
    expect(() => runner.run("apply")).toThrow(/preview first/);
    runner.run("preview", { only: true });
    await finished(runner);
    expect(runner.state().ready).toEqual({ apply: { songs: 7, options: { only: true } } });

    runner.run("apply");
    await finished(runner);
    expect(started.at(-1)).toEqual(["apply", "--apply", "--only"]);
    expect(() => runner.run("apply")).toThrow(/preview first/);
  });

  it("needs a new preview once the reviewed data changed", async () => {
    const runner = create();
    runner.run("preview");
    await finished(runner);
    fs.writeFileSync(path.join(root, "data.txt"), "b");
    expect(runner.state().ready).toEqual({});
    expect(() => runner.run("apply")).toThrow(/out of date/);
  });

  it("isn't offered when the preview found nothing to change", async () => {
    code.preview = "console.log('No saved fields to push. Nothing to do.')";
    const runner = create();
    runner.run("preview");
    await finished(runner);
    expect(runner.state().ready).toEqual({});
  });

  it("can't be stopped halfway", async () => {
    const runner = create();
    runner.run("preview");
    await finished(runner);
    code.apply = "setTimeout(() => {}, 500)";
    runner.run("apply");
    expect(() => runner.stop()).toThrow(/halfway/);
    await finished(runner);
    expect(runner.state().runs.apply.status).toBe("done");
  });
});
