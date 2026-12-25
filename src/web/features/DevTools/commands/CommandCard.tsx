import { useEffect, useRef, useState } from "react";
import {
  commandLine,
  findCommand,
  type CommandOptions,
  type CommandRun,
  type DevCommand,
} from "src/lib/contracts/dev-commands";
import ConfirmationDialog from "~/components/dialogs/confirmation-dialog";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils";
import type { Commands } from "./useCommands";

const STATUS: Record<CommandRun["status"], string> = {
  running: "running…",
  done: "finished",
  failed: "failed",
  stopped: "stopped",
};

export function CommandCard({ command, commands }: { command: DevCommand; commands: Commands }) {
  const [options, setOptions] = useState<CommandOptions>({});
  const [copied, setCopied] = useState(false);
  const { state } = commands;
  const run = state?.runs[command.id];
  const production = command.kind === "production";
  const ready = state?.ready[command.id];
  // A production command always repeats the options of its preview.
  const preview = command.preview ? findCommand(command.preview) : undefined;
  const line = preview
    ? commandLine({ ...command, options: preview.options }, ready?.options)
    : commandLine(command, options);

  const setOption = (name: string, value: true | number | undefined) =>
    setOptions((previous) => {
      const next = { ...previous };
      if (value === undefined) delete next[name];
      else next[name] = value;
      return next;
    });
  const start = () => commands.run(command.id, production ? {} : options);
  const songs = `${ready?.songs ?? 0} ${ready?.songs === 1 ? "song" : "songs"}`;
  const confirmation = production
    ? `This changes ${songs} in the PRODUCTION database, which everyone uses. It can't be stopped halfway; keep the dev server running until it finishes.`
    : command.confirm;
  const runButton = (
    <Button
      size="sm"
      variant={production ? "destructive" : "default"}
      isActive={production ? undefined : true}
      disabled={!state || !!state.running || (production && !ready)}
      onClick={confirmation ? undefined : start}
    >
      {production ? (ready ? `Push ${songs} to production` : "Run the preview first") : "Run"}
    </Button>
  );

  return (
    <article className="flex flex-col gap-2 rounded-lg border bg-card p-4" aria-label={command.id}>
      <p className="font-medium">{command.summary}</p>
      {command.help && <p className="text-sm text-muted-foreground">{command.help}</p>}
      {(command.reads || command.writes) && (
        <p className="text-sm text-muted-foreground">
          {command.reads && <>Reads: {command.reads}. </>}
          {command.writes && <>Changes: <span className={cn(command.writes.startsWith("production") && "font-semibold text-destructive")}>{command.writes}</span>.</>}
        </p>
      )}
      {command.options?.map((option) =>
        option.number ? (
          <label key={option.name} className="flex items-center gap-2 text-sm">
            {option.label}
            <Input
              type="number"
              className="h-8 w-24"
              min={option.number.min}
              max={option.number.max}
              placeholder="all"
              onChange={(e) => setOption(option.name, e.target.value ? Number(e.target.value) : undefined)}
            />
          </label>
        ) : (
          <label key={option.name} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={option.name in options}
              onChange={(e) => setOption(option.name, e.target.checked || undefined)}
            />
            {option.label}
          </label>
        ),
      )}
      <div className="flex flex-wrap items-center gap-2">
        {command.kind !== "manual" &&
          (confirmation ? (
            <ConfirmationDialog
              trigger={runButton}
              title={production ? "Write to production?" : "Are you sure?"}
              description={confirmation}
              confirmText={production ? `Push ${songs}` : "Run"}
              variant={production ? "destructive" : "default"}
              onConfirm={start}
            />
          ) : runButton)}
        {run?.status === "running" && !production && (
          <Button size="sm" variant="outline" onClick={commands.stop}>Stop</Button>
        )}
        <code className="min-w-0 rounded bg-muted px-2 py-1 text-xs break-all">{line}</code>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            void navigator.clipboard.writeText(line);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </Button>
        {run && (
          <span className={cn("text-sm", run.status === "failed" ? "text-destructive" : run.status === "done" ? "text-success" : "text-muted-foreground")}>
            {STATUS[run.status]}
          </span>
        )}
      </div>
      {run && <Output text={run.output} />}
    </article>
  );
}

function Output({ text }: { text: string }) {
  const ref = useRef<HTMLPreElement>(null);
  const atEnd = useRef(true);
  useEffect(() => {
    if (ref.current && atEnd.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [text]);
  return (
    <pre
      ref={ref}
      // Follows new output, unless you scrolled up to read something.
      onScroll={({ currentTarget: el }) => {
        atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      }}
      className="max-h-96 overflow-auto rounded-md border bg-background p-2 font-mono text-xs whitespace-pre-wrap"
    >
      {text || "No output yet."}
    </pre>
  );
}
