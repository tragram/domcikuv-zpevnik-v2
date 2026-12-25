import { useState } from "react";
import {
  AUTOFILL_MODELS_API,
  SHEET_REVIEW_MODELS_API,
  type AutofillSettings,
} from "src/lib/contracts/autofill";
import type { AdminApi } from "src/worker/api-client";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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

const FIELDS = [
  { name: "model", label: "Filling in missing chords", models: AUTOFILL_MODELS_API },
  { name: "reviewModel", label: "Tidying up sheets (admins only)", models: SHEET_REVIEW_MODELS_API },
] as const;

interface AutofillSettingsDialogProps {
  adminApi: AdminApi;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AutofillSettingsDialog({
  adminApi,
  open,
  onOpenChange,
}: AutofillSettingsDialogProps) {
  const [draft, setDraft] = useState<Partial<AutofillSettings>>({});
  const settings = useAutofillSettings(adminApi);
  const save = useSaveAutofillSettings(adminApi);
  const values = settings.data && { ...settings.data, ...draft };
  const changed = FIELDS.some(({ name }) => values?.[name] !== settings.data?.[name]);

  const changeOpen = (next: boolean) => {
    if (save.isPending) return;
    setDraft({});
    save.reset();
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editor AI Models</DialogTitle>
          <DialogDescription>
            Set the models used by the AI features of the editor.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!values || !changed || save.isPending) return;
            save.mutate(values, {
              onSuccess: () => {
                setDraft({});
                onOpenChange(false);
              },
            });
          }}
        >
          {settings.isPending && <p role="status">Loading settings…</p>}
          {settings.isError && (
            <p role="alert" className="text-destructive">Could not load settings. {errorMessage(settings.error)}</p>
          )}
          {FIELDS.map(({ name, label, models }) => (
            <div key={name} className="space-y-2">
              <Label htmlFor={`autofill-${name}`}>{label}</Label>
              <Select
                value={values?.[name] ?? ""}
                disabled={!settings.data || save.isPending}
                onValueChange={(next) => setDraft((prev) => ({ ...prev, [name]: next }))}
              >
                <SelectTrigger id={`autofill-${name}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {models.map((m) => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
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
