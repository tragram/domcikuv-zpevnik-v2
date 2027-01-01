/**
 * Dev only: every package.json command, explained, and which of them the
 * Commands page on /dev may run. The page sends just an id and option names;
 * the dev server (scripts/dev/command-runner.ts) builds the command from here.
 */

export type CommandOption = {
  name: string;
  label: string;
  /** Arguments it adds; a number option appends the number. */
  args: string[];
  number?: { min: number; max: number };
};

export type DevCommand = {
  id: string;
  /** Script name in package.json. */
  script: string;
  group: CommandGroup;
  /** What it does, in one sentence. */
  summary: string;
  /** When to use it, what to watch out for. */
  help?: string;
  reads?: string;
  writes?: string;
  /**
   * run: can be started from the page.
   * production: writes to the live database; needs a preview first.
   * manual: only explained, copy it into a terminal.
   */
  kind: "run" | "production" | "manual";
  /** Fixed arguments. */
  args?: string[];
  options?: CommandOption[];
  /** production: id of its preview. It reuses the options of that preview. */
  preview?: string;
  /** Local files a preview depends on; if they change, it has to be redone. */
  inputs?: string[];
  /** Asked before it runs. */
  confirm?: string;
  /** Rewrites the review file, so nothing may be saved there meanwhile. */
  locksReview?: boolean;
  /** Changes what the review page shows. */
  refreshesReview?: boolean;
};

export const COMMAND_GROUPS = [
  "Video, key, capo, tempo review",
  "Audio analysis",
  "Checks",
  "Run and deploy",
  "Database",
] as const;
export type CommandGroup = (typeof COMMAND_GROUPS)[number];

const REVIEW_FILE = "scripts/youtube-backfill/youtube-links.json";
const AUDIO = "scripts/audio-analysis";

export const DEV_COMMANDS: readonly DevCommand[] = [
  // --- Review ---------------------------------------------------------------
  {
    id: "yt:fetch", script: "yt:fetch", group: "Video, key, capo, tempo review", kind: "run",
    summary: "Loads the current songs from the production database and searches YouTube for the ones without a video.",
    help: "Start here, and run it again after pushing. What you saved in the review is kept; everything else is refreshed. If YouTube starts refusing requests it stops by itself: wait a while and run it again.",
    reads: "production database, YouTube", writes: "the local review file",
    locksReview: true, refreshesReview: true,
  },
  {
    id: "yt:push", script: "yt:push", args: ["--all"], group: "Video, key, capo, tempo review", kind: "run",
    summary: "Shows what pushing would change in production. Writes nothing.",
    help: "Besides what you saved, a push also fills in detected tempos for songs that have none and that nobody reviewed; tick the option to leave those out. Changing a key transposes the chords.",
    reads: "the local review file, production database",
    options: [{ name: "savedOnly", label: "Only what I saved (no unreviewed detections)", args: ["--saved-only"] }],
    inputs: [REVIEW_FILE, `${AUDIO}/results.jsonl`, `${AUDIO}/reference.jsonl`, `${AUDIO}/songs.json`],
  },
  {
    id: "yt:push:apply", script: "yt:push", args: ["--apply"], group: "Video, key, capo, tempo review", kind: "production",
    preview: "yt:push",
    summary: "Writes the previewed changes to the production database.",
    help: "Every change is a new revision, so it can be restored from the song's history. Afterwards click Reset DB Version in the admin dashboard, then run yt:fetch. If it is interrupted, preview and push again: finished songs are skipped.",
    reads: "the local review file", writes: "production database",
    locksReview: true, refreshesReview: true,
  },
  // --- Audio ----------------------------------------------------------------
  {
    id: "audio:export", script: "audio:export", group: "Audio analysis", kind: "run",
    summary: "Saves the list of songs with a YouTube video for the analyzer.",
    help: "Run it when songs or videos were added since the last time.",
    reads: "production database", writes: "songs.json", refreshesReview: true,
  },
  {
    id: "audio:analyze", script: "audio:analyze", group: "Audio analysis", kind: "run",
    summary: "Downloads the audio of songs not analyzed yet and detects tempo, meter and key.",
    help: "Slow, but it can be stopped at any time and continues where it left off. Needs uv (winget install astral-sh.uv); the first run downloads about 1 GB. If YouTube asks to confirm you're not a bot, tick the Firefox option: downloads then go through the account signed in there.",
    reads: "songs.json, YouTube", writes: "results.jsonl", refreshesReview: true,
    options: [
      { name: "limit", label: "At most this many songs", args: ["--limit"], number: { min: 1, max: 1000 } },
      { name: "skipReviewed", label: "Skip songs whose tempo is already reviewed", args: ["--skip-reviewed"] },
      { name: "retryErrors", label: "Try failed videos again", args: ["--retry-errors"] },
      { name: "firefoxCookies", label: "Use YouTube cookies from Firefox", args: ["--cookies-from-browser", "firefox"] },
    ],
  },
  {
    id: "audio:lookup", script: "audio:lookup", group: "Audio analysis", kind: "run",
    summary: "Looks up tempo and key on songbpm.com, as a second opinion for the review.",
    help: "Optional. One song per 1.5 seconds; songs already looked up are skipped, so it can be stopped and continued.",
    reads: "songs.json, songbpm.com", writes: "reference.jsonl", refreshesReview: true,
  },
  {
    id: "audio:report", script: "audio:report", group: "Audio analysis", kind: "run",
    summary: "Turns the detections into suggestions.csv, to be ticked in a spreadsheet.",
    help: "An alternative to reviewing on this page; you don't need both.",
    reads: "songs.json, results.jsonl", writes: "suggestions.csv",
    confirm: "This overwrites suggestions.csv, including any ticks and edits you made in it.",
  },
  {
    id: "audio:apply", script: "audio:apply", group: "Audio analysis", kind: "run",
    summary: "Shows what the ticked rows of suggestions.csv would change in production. Writes nothing.",
    help: "Songs edited since audio:export are skipped.",
    reads: "suggestions.csv, songs.json, production database",
    inputs: [`${AUDIO}/suggestions.csv`, `${AUDIO}/songs.json`],
  },
  {
    id: "audio:apply:apply", script: "audio:apply", args: ["--apply"], group: "Audio analysis", kind: "production",
    preview: "audio:apply",
    summary: "Writes the previewed suggestions to the production database.",
    help: "Every change is a new revision and can be restored from the song's history.",
    reads: "suggestions.csv", writes: "production database",
  },
  // --- Checks ---------------------------------------------------------------
  {
    id: "typecheck", script: "typecheck", group: "Checks", kind: "run",
    summary: "Checks the TypeScript types of the app and the scripts.",
  },
  {
    id: "lint", script: "lint", group: "Checks", kind: "run",
    summary: "Checks the code style and rules (ESLint).",
    help: "Errors fail the check on GitHub; warnings don't.",
  },
  {
    id: "test", script: "test", args: ["--run"], group: "Checks", kind: "run",
    summary: "Runs all tests once.",
    help: "In a terminal, pnpm test keeps running and repeats the affected tests after every change.",
  },
  {
    id: "i18n:extract", script: "i18n:extract", group: "Checks", kind: "run",
    summary: "Collects new and changed interface texts for translation.",
    help: "Run it after changing any text in the app, then fill in the Czech in src/web/locales/cs/messages.po. A missing translation fails the production build.",
    reads: "src/web", writes: "src/web/locales",
  },
  {
    id: "lint:files", script: "lint:files", group: "Checks", kind: "manual",
    summary: "Lints only the given files: pnpm run lint:files src/web/main.tsx",
  },
  // --- Run and deploy ---------------------------------------------------------
  {
    id: "dev", script: "dev", group: "Run and deploy", kind: "manual",
    summary: "Starts the development server you are using now.",
  },
  {
    id: "build", script: "build", group: "Run and deploy", kind: "manual",
    summary: "Builds the production version into dist.",
    help: "Set the environment variable ANALYZE to 1 first to also get bundle-stats.html, a map of what takes up space.",
    writes: "dist",
  },
  {
    id: "preview", script: "preview", group: "Run and deploy", kind: "manual",
    summary: "Builds the production version and serves it locally, on the same port as the dev server.",
    help: "Stop the dev server first. Use it to try what dev doesn't have, such as offline mode.",
  },
  {
    id: "check", script: "check", group: "Run and deploy", kind: "manual",
    summary: "Type-checks, builds, and does a trial deploy that publishes nothing.",
  },
  {
    id: "deploy", script: "deploy", group: "Run and deploy", kind: "manual",
    summary: "Builds and publishes the app to production.",
    help: "Not normally needed. Run any new database migrations first (db:migrate:remote).",
    writes: "production",
  },
  {
    id: "types", script: "types", group: "Run and deploy", kind: "manual",
    summary: "Regenerates the types of the Cloudflare bindings after a change to wrangler.jsonc.",
    writes: "worker-configuration.d.ts",
  },
  // --- Database -------------------------------------------------------------
  {
    id: "sheets:push", script: "sheets:push", group: "Database", kind: "manual",
    summary: "Writes the sheets edited in songs/ to the production database. Only a preview without -- --apply.",
    help: "Needed before such sheets are pushed to GitHub, because the nightly sync would bring the old ones back. Sheets edited in production meanwhile are skipped.",
    reads: "songs/, git history, production database", writes: "production database",
  },
  {
    id: "dev:init", script: "dev:init", group: "Database", kind: "manual",
    summary: "First-time setup: creates the local database and fills it with the songs from the songs folder.",
    writes: "local database",
  },
  {
    id: "db:restore:local", script: "db:restore:local", group: "Database", kind: "manual",
    summary: "Replaces the local database with the newest nightly backup of production.",
    help: "Stop the dev server first. Add --live to copy the production database as it is right now. Needs the R2 keys in .dev.vars.",
    reads: "production backup", writes: "local database (replaced)",
  },
  {
    id: "db:seed", script: "db:seed", group: "Database", kind: "manual",
    summary: "Fills the local database with the songs from the songs folder.",
    writes: "local database",
  },
  {
    id: "db:migrate:local", script: "db:migrate:local", group: "Database", kind: "manual",
    summary: "Applies new migrations from the drizzle folder to the local database.",
    writes: "local database",
  },
  {
    id: "db:migrate:remote", script: "db:migrate:remote", group: "Database", kind: "manual",
    summary: "Applies new migrations to the production database.",
    help: "Run it before the code that needs them is deployed.",
    writes: "production database structure",
  },
  {
    id: "db:generate", script: "db:generate", group: "Database", kind: "manual",
    summary: "Writes a new migration after a change to the database schema in src/lib/db/schema.",
    help: "Read the generated SQL before applying it. Triggers have to be added by hand.",
    writes: "drizzle",
  },
  {
    id: "db:query", script: "db:query", group: "Database", kind: "manual",
    summary: "Runs one SELECT on the local database: pnpm run db:query -- \"SELECT count(*) FROM song\"",
    reads: "local database",
  },
  {
    id: "db:studio:local", script: "db:studio:local", group: "Database", kind: "manual",
    summary: "Opens a table editor for the local database in the browser.",
    writes: "local database, if you edit there",
  },
  {
    id: "db:studio:remote", script: "db:studio:remote", group: "Database", kind: "manual",
    summary: "Opens a table editor for the production database in the browser.",
    help: "Edits there go straight to production, without a revision to go back to.",
    writes: "production database, if you edit there",
  },
  {
    id: "db:create", script: "db:create", group: "Database", kind: "manual",
    summary: "Creates the production database at Cloudflare. It already exists, so you won't need this again.",
  },
];

export const findCommand = (id: string): DevCommand | undefined => DEV_COMMANDS.find((c) => c.id === id);

export type CommandOptions = Record<string, true | number>;

/** Arguments for the chosen options; throws if one isn't allowed. */
export function optionArgs(command: DevCommand, options: CommandOptions): string[] {
  return Object.entries(options).flatMap(([name, value]) => {
    const option = command.options?.find((o) => o.name === name);
    if (!option) throw new Error(`${command.id} has no option "${name}"`);
    if (!option.number) {
      if (value !== true) throw new Error(`"${name}" is on or off`);
      return option.args;
    }
    const { min, max } = option.number;
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
      throw new Error(`"${name}" must be a whole number from ${min} to ${max}`);
    }
    return [...option.args, String(value)];
  });
}

/** What to type into a terminal for the same thing. */
export const commandLine = (command: DevCommand, options: CommandOptions = {}): string =>
  ["pnpm run", command.script, ...(command.args ?? []), ...optionArgs(command, options)].join(" ");

export type CommandRun = {
  id: string;
  status: "running" | "done" | "failed" | "stopped";
  output: string;
  startedAt: number;
  finishedAt?: number;
};

export type CommandsState = {
  running: string | null;
  /** The last run of each command since the dev server started. */
  runs: Record<string, CommandRun>;
  /** production commands that may run now, and how many songs they would change. */
  ready: Record<string, { songs: number; options: CommandOptions }>;
  /** The review file is being rewritten: nothing can be saved. */
  reviewLocked: boolean;
};
