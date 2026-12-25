import { COMMAND_GROUPS, DEV_COMMANDS, findCommand } from "src/lib/contracts/dev-commands";
import { CommandCard } from "./CommandCard";
import type { Commands } from "./useCommands";

/** Every package.json command, explained; the safe ones can be run. */
export function CommandsPage({ commands }: { commands: Commands }) {
  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-4 px-4 pb-16 sm:px-8">
      <h1 className="text-2xl font-bold">Commands</h1>
      <p className="text-sm text-muted-foreground">
        Everything from package.json. Commands without a Run button would disturb the running dev server or change
        production directly: copy them into a terminal. One command runs at a time.
      </p>
      <CommandError commands={commands} />
      {COMMAND_GROUPS.map((group, index) => (
        <details key={group} open={index === 0} className="rounded-lg border p-4">
          <summary className="cursor-pointer font-semibold">{group}</summary>
          <div className="mt-3 flex flex-col gap-3">
            {DEV_COMMANDS.filter((c) => c.group === group).map((command) => (
              <CommandCard key={command.id} command={command} commands={commands} />
            ))}
          </div>
        </details>
      ))}
    </main>
  );
}

const STEPS_BEFORE = ["yt:fetch", "audio:export", "audio:analyze", "audio:lookup"];
const STEPS_AFTER = ["yt:push", "yt:push:apply"];

/** The commands of the song review, in the order they're used. */
export function ReviewCommands({ commands }: { commands: Commands }) {
  const list = (ids: string[]) =>
    ids.map((id) => <CommandCard key={id} command={findCommand(id)!} commands={commands} />);
  return (
    <details className="rounded-lg border p-4">
      <summary className="cursor-pointer font-semibold">Commands: load songs, analyze audio, push to production</summary>
      <div className="mt-3 flex flex-col gap-3">
        <CommandError commands={commands} />
        <h3 className="font-semibold">1. Before reviewing</h3>
        <p className="text-sm text-muted-foreground">
          Load the songs, then analyze the ones with new videos. Each step continues where it last stopped.
        </p>
        {list(STEPS_BEFORE)}
        <h3 className="font-semibold">2. Review the songs below</h3>
        <p className="text-sm text-muted-foreground">Saving here only changes a file on this computer.</p>
        <h3 className="font-semibold">3. Push what you saved</h3>
        {list(STEPS_AFTER)}
      </div>
    </details>
  );
}

function CommandError({ commands }: { commands: Commands }) {
  return commands.error ? <p role="alert" className="text-sm text-destructive">{commands.error}</p> : null;
}
