import { useState } from "react";
import ReactDiffViewer from "react-diff-viewer-continued";
import { useTheme } from "next-themes";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { History } from "lucide-react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import ConfirmationDialog from "~/components/dialogs/confirmation-dialog";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { useUserData } from "~/hooks/use-user-data";
import { useIsOnline } from "~/hooks/use-is-online";
import {
  refreshSongVersions,
  restoreSongRevision,
  revisionsQueryOptions,
} from "~/services/version-service";
import { songContentFields } from "src/lib/song-content";
import { errorMessage } from "~/lib/error-message";
import { formatSongContent, songContentLabelMessages } from "~/lib/song-content-labels";
import { versionStatusLabel } from "~/features/SongView/utils/versionDetails";
import type { SongData } from "src/lib/songData";

const formatStatus = (status: string) =>
  versionStatusLabel(status as NonNullable<SongData["versionStatus"]>) ?? status;

export function SongRevisionHistory({
  songId,
  versionId,
  ownerId,
  currentRevision,
  status,
  merged,
  iconOnly = false,
}: {
  songId: string;
  versionId: string;
  ownerId?: string;
  currentRevision?: number;
  status?: string;
  merged?: boolean;
  iconOnly?: boolean;
}) {
  const { t, i18n } = useLingui();
  const { userData } = useUserData();
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const [restoring, setRestoring] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const { resolvedTheme } = useTheme();
  const cache = useQueryClient();
  const router = useRouter();
  const online = useIsOnline();
  const viewer = userData?.profile;
  const allowed = !!viewer && (viewer.id === ownerId || viewer.isAdmin);
  const history = useQuery({
    ...revisionsQueryOptions(songId, versionId, viewer?.id ?? "", offset),
    enabled: allowed && open && online,
  });
  const canRestore =
    allowed &&
    !merged &&
    status !== "deleted" &&
    (status === "pending" || viewer?.isAdmin || viewer?.isTrusted);
  async function restore(number: number) {
    if (!currentRevision) return;
    setRestoring(true);
    try {
      await restoreSongRevision(songId, versionId, number, currentRevision);
      await refreshSongVersions(cache, songId);
      await router.invalidate();
      toast.success(t`Content restored as a new revision`);
      setOpen(false);
    } catch (error) {
      toast.error(errorMessage(error, t`Could not restore revision`));
    } finally {
      setRestoring(false);
    }
  }
  if (!allowed) return null;
  return (
    <>
      <Button
        variant={iconOnly ? "ghost" : "outline"}
        size="sm"
        onClick={() => setOpen(true)}
        aria-label={t`Revision history`}
        title={t`Revision history`}
        className={iconOnly ? "size-8 p-0" : undefined}
      >
        <History className="size-4" />{!iconOnly && t`Revision history`}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl [&>*]:min-w-0">
          <DialogHeader>
            <DialogTitle><Trans>Revision history</Trans></DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            <Trans>
              Each entry shows saved changes to this version’s sheet or status.
              Restoring content creates a new revision.
            </Trans>
          </p>
          {history.isError && (
            <p role="alert">
              <Trans>Could not load history.</Trans> {errorMessage(history.error)}{" "}
              <Button variant="link" size="sm" onClick={() => void history.refetch()}><Trans>Try again</Trans></Button>
            </p>
          )}
          {!history.data && (
            <p>
              {online
                ? t`Loading history…`
                : t`Connect to load revision history.`}
            </p>
          )}
          {history.data?.revisions.map((revision) => {
            const previous = revision.previousContent;
            const sheetChanged = !!previous && previous.chordpro !== revision.content.chordpro;
            const changedFields = previous ? songContentFields.filter((key) =>
              key !== "chordpro" && previous[key] !== revision.content[key]) : [];
            const previousStatus = revision.previousStatus && formatStatus(revision.previousStatus);
            const newStatus = formatStatus(revision.status);
            const statusChange = revision.previousStatus && revision.previousStatus !== revision.status
              ? t`Status changed from ${previousStatus} to ${newStatus}`
              : undefined;
            return (
              <details
                key={revision.id}
                className="min-w-0 rounded-lg border p-3"
                onToggle={(event) => {
                  const isOpen = event.currentTarget.open;
                  setExpanded((previous) => {
                    const next = new Set(previous);
                    if (isOpen) next.add(revision.id);
                    else next.delete(revision.id);
                    return next;
                  });
                }}
              >
                <summary className="cursor-pointer">
                  {new Date(revision.createdAt).toLocaleString(i18n.locale)} ·{" "}
                  {revision.contributorName}
                  {revision.number === currentRevision ? ` · ${t`Current`}` : ""}
                  {statusChange && ` · ${statusChange}`}
                </summary>
                {expanded.has(revision.id) && (
                  <div className="mt-3 space-y-3">
                    {previous ? (
                      <>
                        {!sheetChanged && changedFields.length === 0 && !statusChange && (
                          <p className="text-sm text-muted-foreground"><Trans>No visible changes.</Trans></p>
                        )}
                        {sheetChanged && (
                          <div className="min-w-0 overflow-x-auto">
                            <ReactDiffViewer
                              oldValue={previous.chordpro}
                              newValue={revision.content.chordpro}
                              splitView={false}
                              useDarkTheme={resolvedTheme === "dark"}
                              leftTitle={t`Previous revision`}
                              rightTitle={t`Selected revision`}
                            />
                          </div>
                        )}
                        {changedFields.length > 0 && (
                          <dl className="space-y-2 text-sm">
                            {changedFields.map((key) => (
                              <div key={key}>
                                <dt className="font-medium">
                                  {i18n._(songContentLabelMessages[key])}
                                </dt>
                                <dd>
                                  <del className="text-destructive">
                                    {formatSongContent(key, previous[key]) ?? t`Empty`}
                                  </del>
                                  {" → "}
                                  <ins className="text-success no-underline">
                                    {formatSongContent(key, revision.content[key]) ?? t`Empty`}
                                  </ins>
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        <Trans>First saved revision.</Trans>
                      </p>
                    )}
                    <details>
                      <summary className="cursor-pointer text-sm">
                        <Trans>Full saved content</Trans>
                      </summary>
                      <dl className="my-3 grid grid-cols-[auto_1fr] gap-x-4 text-sm">
                        {songContentFields
                          .filter((key) => key !== "chordpro")
                          .map((key) => (
                            <div key={key} className="contents">
                              <dt className="text-muted-foreground">
                                {i18n._(songContentLabelMessages[key])}
                              </dt>
                              <dd>{formatSongContent(key, revision.content[key]) ?? "—"}</dd>
                            </div>
                          ))}
                      </dl>
                      <pre className="whitespace-pre-wrap break-words rounded bg-muted p-3 text-sm">
                        {revision.content.chordpro}
                      </pre>
                    </details>
                    {canRestore && revision.number !== currentRevision && (
                      <ConfirmationDialog
                        trigger={
                          <Button className="mt-3" disabled={!online || restoring || !currentRevision}>
                            <Trans>Restore this content</Trans>
                          </Button>
                        }
                        title={t`Restore this content`}
                        description={t`Restore this content as a new revision? Later history will be preserved.`}
                        confirmText={t`Restore`}
                        onConfirm={() => restore(revision.number)}
                      />
                    )}
                  </div>
                )}
              </details>
            );
          })}
          <div className="flex justify-between">
            <Button
              variant="outline"
              disabled={!offset}
              onClick={() => setOffset(Math.max(0, offset - 25))}
            >
              <Trans>Newer</Trans>
            </Button>
            <Button
              variant="outline"
              disabled={history.data?.nextOffset == null}
              onClick={() => setOffset(history.data?.nextOffset ?? offset)}
            >
              <Trans>Older</Trans>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
