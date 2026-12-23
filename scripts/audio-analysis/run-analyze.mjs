/**
 * Runs analyze.py with uv, finding uv even when the terminal's PATH predates
 * its install (winget only updates PATH for programs started afterwards).
 *
 *   pnpm run audio:analyze -- [options]   (see analyze.py --help)
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const exe = process.platform === "win32" ? "uv.exe" : "uv";
const home = os.homedir();
const candidates = [
  ...(process.env.PATH ?? "").split(path.delimiter).filter(Boolean),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Microsoft", "WinGet", "Links"),
  path.join(home, ".local", "bin"),
  path.join(home, ".cargo", "bin"),
]
  .filter(Boolean)
  .map((dir) => path.join(dir, exe));

const uv = candidates.find((file) => fs.existsSync(file));
if (!uv) {
  console.error(
    "uv not found. Install it (Windows: `winget install astral-sh.uv`, " +
      "elsewhere: https://docs.astral.sh/uv/getting-started/installation/).",
  );
  process.exit(1);
}

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "analyze.py");
const result = spawnSync(uv, ["run", script, ...process.argv.slice(2)], { stdio: "inherit" });
if (result.error) {
  console.error(`Couldn't start ${uv}: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
