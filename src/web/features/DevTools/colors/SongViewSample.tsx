// Dev-only: a static song view built from the real pieces (toolbar buttons,
// FancySwitch, chord-sheet renderer and SongView.css) for tuning colors.
import { Guitar, MoveDiagonal, MoveHorizontal, PencilRuler, Settings2, Undo2, Heart } from "lucide-react";
import { useMemo, useState } from "react";
import { SongData } from "src/lib/songData";
import FancySwitch from "~/components/FancySwitch";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { songPanelClassName } from "~/features/SongView/components/songPanel";
import { renderSong } from "~/features/SongView/utils/songRendering";
import "~/features/SongView/SongView.css";

const CHORDPRO = `{start_of_verse}
[Am]Ráno je [C]šedé a [G]vlak už [Am]jel,
[Am]kufr mám [C]lehký, co [G]bych tu [E]chtěl.
{end_of_verse}

{start_of_chorus}
[F]Jen ať to [C]zní, ať [G]to zní dál,
[F]cesta je [C]dlouhá a [E]já bych hrál.
{end_of_chorus}

{start_of_verse}
[Am]Večer je [C]modrý a [G]nádraží [Am]spí,
[Am]v kapse mám [C]písničku, [G]co se mi [E]zdí.
{end_of_verse}`;

// Stand-in for a song illustration: colorful, so the tint is visible.
const ILLUSTRATION =
  "radial-gradient(circle at 20% 30%, #e0794a 0, transparent 45%), radial-gradient(circle at 75% 60%, #3d6fa8 0, transparent 50%), radial-gradient(circle at 50% 90%, #5f9a5a 0, transparent 40%), #c9b48a";

const KEYS = ["C", "C#", "D", "Es", "E", "F", "F#", "G", "As", "A", "B", "H"];

export default function SongViewSample() {
  const [illustration, setIllustration] = useState(true);
  const [layout, setLayout] = useState("compact");
  const [key, setKey] = useState("A");
  const html = useMemo(() => renderSong(Object.assign(SongData.empty(), { chordpro: CHORDPRO }), 0, true), []);

  return (
    <section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <div className="flex items-center gap-3">
        <h2 className="font-semibold">Song view</h2>
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" checked={illustration} onChange={(e) => setIllustration(e.target.checked)} />
          illustration (off = source-themed song)
        </label>
      </div>

      <div className="relative isolate overflow-hidden rounded-lg border bg-background">
        {illustration && (
          <div className="absolute inset-0 -z-10 overflow-clip">
            <div className="absolute -inset-[5%] blur-lg" style={{ background: ILLUSTRATION }}>
              <div className="h-full w-full bg-illustration-tint" />
            </div>
          </div>
        )}

        {/* Toolbar: same classes as ToolbarBase, minus the fixed positioning. */}
        <div className="p-3">
          <div
            id="toolbar"
            className="flex w-full flex-wrap items-center gap-2 rounded-[1.75rem] bg-toolbar p-2 shadow-md outline-2 outline-border backdrop-blur-md dark:bg-glass/10"
          >
            <Button size="icon" variant="circular"><Undo2 /></Button>
            <Button size="icon" variant="circular" isActive><Guitar /></Button>
            <FancySwitch
              options={[
                { value: "compact", label: "Kompaktní", icon: <MoveDiagonal /> },
                { value: "custom", label: "Vlastní", icon: <PencilRuler /> },
                { value: "scroll", label: "Posouvání", icon: <MoveHorizontal /> },
              ]}
              selectedOption={layout}
              setSelectedOption={setLayout}
              roundedClass="rounded-full"
            />
            <FancySwitch
              options={KEYS.map((k) => ({ value: k, label: k }))}
              selectedOption={key}
              setSelectedOption={setKey}
              roundedClass="rounded-full"
            />
            <Button size="icon" variant="circular" className="ml-auto"><Settings2 /></Button>
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-6 p-4 sm:p-8">
          <div id="content-wrapper" className="min-w-0 flex-1 font-semibold text-foreground" style={{ fontSize: "16px" }}>
            <div className="mb-4 flex w-full justify-between text-primary dark:text-foreground">
              <div className="song-heading flex flex-col">
                <h2 className="font-semibold uppercase">Ukázková kapela</h2>
                <h2 className="text-[1.125em] font-bold">Vlak v šest</h2>
              </div>
              <div className="text-right text-[0.6em] dark:text-muted-foreground">Capo: 2</div>
            </div>
            <div id="song-content-wrapper" dangerouslySetInnerHTML={{ __html: html }} />
          </div>

          {/* A song panel (version details / settings dropdown surface). */}
          <div className={cn(songPanelClassName, "w-64 p-1 text-sm font-normal")}>
            <h3 className="px-2 pt-1.5 pb-2 text-xs font-semibold uppercase tracking-wider text-primary">Version details</h3>
            <div className="border-t" />
            <ul className="py-1">
              <li className="rounded-lg bg-accent px-2 py-1.5">
                <p className="text-primary">Official version</p>
                <p className="text-tiny text-muted-foreground">12. 3. 2026 · Admin</p>
              </li>
              <li className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-accent">
                <div>
                  <p>Your version</p>
                  <p className="text-tiny text-muted-foreground">Key A · Capo 2</p>
                </div>
                <span className="inline-flex size-8 items-center justify-center rounded-full bg-control-surface text-primary">
                  <Heart className="size-4" />
                </span>
              </li>
              <li className="rounded-lg bg-accent px-2 py-1.5">accent (hover)</li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
