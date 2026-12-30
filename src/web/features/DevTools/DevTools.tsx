/** The /dev page: theme, colors, song review and the project's commands. Dev server only. */
import { Link, useSearch } from "@tanstack/react-router";
import { buttonVariants } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { SwatchPage } from "./colors/SwatchPage";
import { CommandsPage } from "./commands/CommandsPage";
import { useCommands } from "./commands/useCommands";
import { SongReview } from "./songs/SongReview";
import { Samples } from "./theme/Samples";
import { useWatchMainCss } from "./theme/store";
import { ThemeStudio } from "./theme/ThemeStudio";

const TOOLS = [
  { id: "theme", label: "Theme" },
  { id: "colors", label: "Colors" },
  { id: "tempo", label: "Tempo & time" },
  { id: "keys", label: "Keys & video" },
  { id: "commands", label: "Commands" },
] as const;

export default function DevTools() {
  const { tool = "theme" } = useSearch({ from: "/dev" });
  // A page for the frames of the Theme tab, not a tool of its own.
  return tool === "samples" ? <Samples /> : <Tools tool={tool} />;
}

function Tools({ tool }: { tool: (typeof TOOLS)[number]["id"] }) {
  useWatchMainCss();
  const commands = useCommands();
  const running = commands.state?.running;
  return (
    <div className="min-h-dvh">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3 sm:px-8" aria-label="Dev tools">
        {TOOLS.map(({ id, label }) => (
          <Link
            key={id}
            to="/dev"
            search={{ tool: id }}
            aria-current={id === tool ? "page" : undefined}
            className={cn(buttonVariants({ size: "sm", isActive: id === tool }))}
          >
            {label}
          </Link>
        ))}
        {running && <span className="text-sm text-muted-foreground">{running} is running…</span>}
        <Link to="/" className="ml-auto text-sm text-primary hover:underline">Back to the songbook</Link>
      </nav>
      {tool === "theme" && <ThemeStudio />}
      {tool === "colors" && <SwatchPage />}
      {/* One instance for both, so unsaved edits survive switching between them. */}
      {(tool === "tempo" || tool === "keys") && <SongReview view={tool} commands={commands} />}
      {tool === "commands" && <CommandsPage commands={commands} />}
    </div>
  );
}
