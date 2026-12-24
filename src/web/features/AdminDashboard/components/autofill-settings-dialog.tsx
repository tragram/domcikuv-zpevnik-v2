import { useState } from "react";
import { AUTOFILL_MODELS_API, type AutofillModel } from "src/lib/contracts/autofill";
import type { AdminApi } from "src/worker/api-client";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { errorMessage } from "~/lib/error-message";
import {
  useAutofillSettings,
  useSaveAutofillSettings,
} from "~/services/admin-hooks";

export function AutofillSettingsDialog({ adminApi }: { adminApi: AdminApi }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<AutofillModel>();
  const settings = useAutofillSettings(adminApi);
  const save = useSaveAutofillSettings(adminApi);
  const model = draft ?? settings.data?.model;
  const changed = model !== settings.data?.model;

  const changeOpen = (next: boolean) => {
    if (save.isPending) return;
    setDraft(undefined);
    save.reset();
    setOpen(next);
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="ml-auto mr-2">
          Chord Autofill
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Chord Autofill</DialogTitle>
          <DialogDescription>
            Set the model used by the editor to fill in missing chords.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!model || !changed || save.isPending) return;
            save.mutate({ model }, {
              onSuccess: () => {
                setDraft(undefined);
                setOpen(false);
              },
            });
          }}
        >
          {settings.isPending && <p role="status">Loading settings…</p>}
          {settings.isError && (
            <p role="alert" className="text-destructive">Could not load settings. {errorMessage(settings.error)}</p>
          )}
          <div className="space-y-2">
            <Label htmlFor="autofill-model">Model</Label>
            <Select
              value={model ?? ""}
              disabled={!settings.data || save.isPending}
              onValueChange={(next: AutofillModel) => setDraft(next)}
            >
              <SelectTrigger id="autofill-model">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AUTOFILL_MODELS_API.map((m) => (
                  <SelectItem key={m} value={m}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {save.isError && (
            <p role="alert" className="text-destructive">Could not save settings. {errorMessage(save.error)}</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={() => changeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!settings.data || !changed || save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
