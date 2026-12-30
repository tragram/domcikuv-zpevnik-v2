/** What is hard to reach in the app: hovered and disabled states, messages, dialogs. Shown in a frame of the Theme tab. */
import { Heart, Search, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";
import SongViewSample from "../colors/SongViewSample";

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex flex-col gap-3">
    <h2 className="font-semibold">{title}</h2>
    <div className="flex flex-wrap items-center gap-3">{children}</div>
  </section>
);

export function Samples() {
  return (
    <div className="flex min-h-dvh flex-col gap-8 p-6">
      <Group title="Buttons">
        <Button>Main action</Button>
        <Button isActive>Toggle on</Button>
        <Button isActive={false}>Toggle off</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="outline" className="bg-accent">Outline, hovered</Button>
        <Button variant="outline" disabled>Disabled</Button>
        <Button variant="circular" size="icon"><Heart /></Button>
        <Button variant="circular" size="icon" className="bg-control-hover"><Heart /></Button>
        <Button variant="circular" size="icon" isActive><Heart /></Button>
        <Button variant="link">Link</Button>
        <Button variant="destructive"><Trash2 />Delete</Button>
        <Button variant="destructive-outline">Delete, quiet</Button>
      </Group>

      <Group title="Forms">
        <Input className="w-48" placeholder="Empty field" />
        <Input className="w-48" defaultValue="Filled field" />
        <Input className="w-48 border-ring ring-[3px] ring-ring/50" defaultValue="Focused field" />
        <label className="flex items-center gap-2 text-sm"><Checkbox checked /> Checked</label>
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={false} /> Not checked</label>
        <Switch checked /><Switch checked={false} />
        <Badge>Badge</Badge><Badge variant="secondary">Quiet badge</Badge>
      </Group>

      <Group title="Messages">
        <p className="text-success">Saved</p>
        <p className="text-warning">You are offline</p>
        <p className="text-info">New version</p>
        <p className="text-destructive">Something went wrong</p>
        <p className="text-muted-foreground">Less important text</p>
      </Group>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md">
          <p className="px-2 py-1.5 font-semibold">Menu</p>
          <p className="rounded-sm px-2 py-1.5">Item</p>
          <p className="rounded-sm bg-accent px-2 py-1.5 text-accent-foreground">Hovered item</p>
          <p className="flex items-center gap-2 rounded-sm px-2 py-1.5 text-muted-foreground"><Search className="size-4" />Search…</p>
        </div>
        <div className="rounded-lg border">
          <div className="border-b bg-muted px-4 py-2 text-sm font-medium text-muted-foreground">Table header</div>
          <div className="border-b px-4 py-2">Row</div>
          <div className="bg-accent px-4 py-2">Hovered row</div>
        </div>
        <div className="relative overflow-hidden rounded-lg border">
          <p className="p-3">The page behind a dialog</p>
          <div className="absolute inset-0 bg-overlay" />
          <div className="relative m-4 flex flex-col gap-3 rounded-lg border bg-background p-4 shadow-lg">
            <p className="font-semibold">Dialog</p>
            <p className="text-sm text-muted-foreground">Do you want to continue?</p>
            <div className="flex justify-end gap-2"><Button variant="outline" size="sm">Cancel</Button><Button size="sm">Continue</Button></div>
          </div>
        </div>
      </div>

      <SongViewSample />
    </div>
  );
}
