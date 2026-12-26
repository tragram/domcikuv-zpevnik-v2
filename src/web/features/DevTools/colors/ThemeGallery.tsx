/** All light themes side by side, each on the same small sample of the app. */
import { Heart, Search, Settings2 } from "lucide-react";
import { Fragment, useMemo, type CSSProperties } from "react";
import { SongData } from "src/lib/songData";
import { Button } from "~/components/ui/button";
import { renderSong } from "~/features/SongView/utils/songRendering";
import "~/features/SongView/SongView.css";
import { cn } from "~/lib/utils";
import { LIGHT_THEMES, type LightTheme } from "./themes";

const CHORDPRO = `{start_of_verse}
[Am]Ráno je [C]šedé a [G]vlak už [Am]jel,
{end_of_verse}

{start_of_chorus}
[F]Jen ať to [C]zní, ať [G]to zní dál.
{end_of_chorus}`;

// Stand-in for a song illustration.
const ILLUSTRATION = "linear-gradient(100deg, #c9b48a, #e0794a 30%, #3d6fa8 65%, #5f9a5a)";

type GalleryTheme = Omit<LightTheme, "group"> & { group?: LightTheme["group"] };

const CURRENT: GalleryTheme = { name: "Current", description: "The light theme as it is in main.css now.", tokens: {} };
const THEMES: GalleryTheme[] = [CURRENT, ...LIGHT_THEMES];

type ThemeGalleryProps = {
  /** The light variables of main.css, without edits. */
  base: Map<string, string>;
  brand: string;
  valueOf: (name: string) => string;
  onPick: (theme: Pick<LightTheme, "tokens">) => void;
};

export function ThemeGallery({ base, brand, valueOf, onPick }: ThemeGalleryProps) {
  const html = useMemo(() => renderSong(Object.assign(SongData.empty(), { chordpro: CHORDPRO }), 0, true), []);
  const isShown = ({ tokens }: Pick<LightTheme, "tokens">) =>
    tokens === CURRENT.tokens
      ? [...base].every(([name, value]) => name === "--brand" || valueOf(name) === value)
      : Object.entries(tokens).every(([name, value]) => valueOf(name) === value);

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="font-semibold">Light themes</h2>
        <p className="text-sm text-muted-foreground">
          Pick one to see it on the whole page, adjust it below, then “copy main.css”. Picking replaces your edits of the light theme (undo brings them back).
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {THEMES.map((theme, i) => {
          const shown = isShown(theme);
          const startsGroup = theme.group && theme.group !== THEMES[i - 1]?.group;
          return (
            <Fragment key={theme.name}>
              {startsGroup && <h3 className="col-span-full mt-2 font-semibold">{theme.group}</h3>}
              <article className={cn("flex flex-col overflow-hidden rounded-lg border bg-card", shown && "outline-2 outline-primary")}>
                {/* Every variable is declared again, so that the derived ones
                    are computed from this theme and not inherited from <body>. */}
                <div style={{ ...Object.fromEntries(base), "--brand": brand, ...theme.tokens } as CSSProperties} aria-hidden inert>
                  <ThemeSample html={html} />
                </div>
                <div className="flex flex-1 items-center gap-3 border-t p-3">
                  <div className="flex-1">
                    <h4 className="text-sm font-semibold">{theme.name}</h4>
                    <p className="text-xs text-muted-foreground">{theme.description}</p>
                  </div>
                  <Button size="sm" isActive={shown} aria-pressed={shown} aria-label={`Use ${theme.name}`} onClick={() => onPick(theme)}>
                    {shown ? "shown" : "use"}
                  </Button>
                </div>
              </article>
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}

function ThemeSample({ html }: { html: string }) {
  return (
    <div className="flex flex-col gap-3 bg-background p-3 text-foreground">
      <div className="flex items-center gap-2 rounded-full bg-toolbar p-1.5 shadow-md outline-2 outline-border">
        <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full bg-control-surface px-3 text-sm font-medium text-primary outline-2 outline-border">
          <Search className="size-4" /> Hledat
        </div>
        <Button size="icon" variant="circular" isActive className="size-9"><Heart /></Button>
        <Button size="icon" variant="circular" className="size-9"><Settings2 /></Button>
      </div>

      {/* A row of the song list. */}
      <div className="relative flex h-12 items-center overflow-hidden rounded-full p-1">
        <div className="absolute -inset-2 blur-md" style={{ background: ILLUSTRATION }} />
        <div className="relative flex h-full w-full flex-col justify-center rounded-full bg-glass/80 px-5 leading-tight">
          <span className="text-sm font-bold">Vlak v šest</span>
          <span className="text-xs">Ukázková kapela</span>
        </div>
      </div>

      {/* The song view, on a tinted illustration. */}
      <div className="relative isolate overflow-hidden rounded-lg">
        <div className="absolute -inset-2 -z-10 blur-lg" style={{ background: ILLUSTRATION }} />
        <div className="bg-illustration-tint p-3 text-[13px] font-semibold" dangerouslySetInnerHTML={{ __html: html }} />
      </div>

      <div className="flex flex-col gap-2 rounded-xl border bg-card p-3 text-sm">
        <div className="flex items-center justify-between rounded-md bg-accent px-2 py-1 text-accent-foreground">
          Oficiální verze <span className="text-xs text-muted-foreground">Capo 2</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" isActive>Uložit</Button>
          <Button size="sm" variant="outline">Zrušit</Button>
          <span className="text-xs text-success">Uloženo</span>
          <span className="text-xs text-destructive">Chyba</span>
        </div>
      </div>
    </div>
  );
}
