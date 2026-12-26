import { Trans, useLingui } from "@lingui/react/macro";
import { Link, type ErrorComponentProps } from "@tanstack/react-router";
import { House, RefreshCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { getIsOnline, useIsOnline } from "~/hooks/use-is-online";
import { resetAppAssets, retryAppLoad, updateLabels, useAppUpdate } from "~/services/app-updates";
import { repairOfflineData } from "~/services/song-service";
import ConfirmationDialog from "./dialogs/confirmation-dialog";
import { Button } from "./ui/button";

import { assetLoadError } from "~/lib/asset-load-error";

export function CustomError({ error }: ErrorComponentProps) {
  const { t, i18n } = useLingui();
  const online = useIsOnline();
  const update = useAppUpdate();
  const [retrying, setRetrying] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [repairFailed, setRepairFailed] = useState(false);
  const message = typeof error?.message === "string" ? error.message : undefined;
  const assetError = assetLoadError.test(`${error?.name ?? ""} ${message ?? ""}`);
  const repairAssets = online && assetError;
  const restarting = !repairAssets && update === "restarting";
  const busy = retrying || restarting || repairing;

  useEffect(() => {
    console.error("Songbook error:", error);
  }, [error]);

  async function retry() {
    setRetrying(true);
    try {
      await retryAppLoad();
    } finally {
      setRetrying(false);
    }
  }

  async function repair() {
    if (!getIsOnline()) return;
    setRepairFailed(false);
    setRepairing(true);
    try {
      if (assetError) await resetAppAssets();
      else await repairOfflineData();
      window.location.reload();
    } catch (err) {
      console.error("Songbook repair failed:", err);
      setRepairFailed(true);
      setRepairing(false);
    }
  }

  const repairLabel = repairing ? t`Repairing…` : t`Repair app`;
  const primaryLabel = repairAssets
    ? repairLabel
    : restarting || retrying
      ? t`Trying again…`
      : online && update === "ready"
        ? i18n._(updateLabels.ready)
        : t`Try again`;

  return (
    <div className="min-w-0 flex-1 p-4 flex flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-2xl font-bold"><Trans>Something went wrong</Trans></h1>
      <p className="text-sm text-muted-foreground">
        {online ? t`We couldn’t open this page. Try again or return to the songbook.`
          : t`You’re offline. Try opening the page again once you’re connected.`}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button onClick={repairAssets ? repair : retry} disabled={busy}>
          <RefreshCcw />
          {primaryLabel}
        </Button>
        <Button variant="outline" asChild>
          <Link to="/">
            <House />
            <Trans>Back to songbook</Trans>
          </Link>
        </Button>
      </div>
      {online && !assetError && update === "otherTabs" && (
        <p role="status" className="text-sm text-muted-foreground">
          <Trans>Another songbook tab didn’t respond. Open it and retry. If it’s running an older version, finish your work there and close it.</Trans>
        </p>
      )}
      {repairFailed && <p role="alert" className="text-sm text-muted-foreground"><Trans>The repair couldn’t finish. Please try again.</Trans></p>}
      {!assetError && (
        <ConfirmationDialog
          trigger={<Button variant="outline" size="sm" disabled={!online || busy}>{repairLabel}</Button>}
          title={t`Repair the songbook?`}
          description={t`Repair downloads the songs and your songbook again, then reloads the app. Reopen any other sheets you need while you’re online to save them again. Repair keeps your settings and saved drafts.`}
          confirmText={t`Repair and reload`}
          variant="destructive"
          onConfirm={repair}
        />
      )}
      {message && (
        <details className="max-w-full text-sm text-muted-foreground">
          <summary className="cursor-pointer"><Trans>Technical details</Trans></summary>
          <p className="mt-2 wrap-anywhere">{message}</p>
        </details>
      )}
    </div>
  );
}
