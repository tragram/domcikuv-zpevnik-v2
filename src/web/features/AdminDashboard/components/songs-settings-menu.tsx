import { ListRestart, Settings2, Sparkles, WandSparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { AdminApi } from "src/worker/api-client";
import ConfirmationDialog from "~/components/dialogs/confirmation-dialog";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { useResetVersionDB } from "~/services/admin-hooks";
import { AutofillSettingsDialog } from "./autofill-settings-dialog";
import { HIDEABLE_COLUMNS, useSongsTableSettings } from "./songs-table-settings";

export function SongsSettingsMenu({ adminApi }: { adminApi: AdminApi }) {
  const {
    hiddenColumns,
    setColumnVisibility,
    autoGenerateIllustration,
    setAutoGenerateIllustration,
  } = useSongsTableSettings();
  const [autofillOpen, setAutofillOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const resetDB = useResetVersionDB(adminApi);

  // The dialogs sit outside the menu, whose content unmounts when it closes.
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" className="ml-auto mr-2">
            <Settings2 className="mr-2 h-4 w-4" />
            Settings
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
          {HIDEABLE_COLUMNS.map((column) => (
            <DropdownMenuCheckboxItem
              key={column.id}
              checked={!hiddenColumns.includes(column.id)}
              onCheckedChange={(visible) =>
                setColumnVisibility(column.id, visible)
              }
              onSelect={(event) => event.preventDefault()}
            >
              {column.label}
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuSeparator className="my-1" />
          <DropdownMenuLabel>Automation</DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            checked={autoGenerateIllustration}
            onCheckedChange={setAutoGenerateIllustration}
            onSelect={(event) => event.preventDefault()}
            title="Auto-illustrate on approval when the song has no illustration yet"
          >
            <Sparkles />
            Auto-illustrate on approval
          </DropdownMenuCheckboxItem>
          <DropdownMenuItem onSelect={() => setAutofillOpen(true)}>
            <WandSparkles />
            Editor AI models…
          </DropdownMenuItem>
          <DropdownMenuSeparator className="my-1" />
          <DropdownMenuItem
            variant="destructive"
            disabled={resetDB.isPending}
            onSelect={() => setResetOpen(true)}
          >
            <ListRestart />
            {resetDB.isPending ? "Resetting..." : "Reset DB version…"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AutofillSettingsDialog
        adminApi={adminApi}
        open={autofillOpen}
        onOpenChange={setAutofillOpen}
      />
      <ConfirmationDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Reset Database Version"
        description={
          <div className="space-y-2">
            <p>
              <strong>Warning:</strong> This forces all clients to reload their
              song database.
            </p>
            <p>Use this when:</p>
            <ul className="list-disc list-inside space-y-1">
              <li>Multiple songs have been updated</li>
              <li>Critical changes need immediate propagation</li>
            </ul>
          </div>
        }
        confirmText="Yes, Reset DB Version"
        variant="destructive-outline"
        cancelText="Cancel"
        onConfirm={() =>
          resetDB.mutateAsync(undefined, {
            onSuccess: () => toast.success("Song database version reset"),
          })
        }
        isLoading={resetDB.isPending}
      />
    </>
  );
}
