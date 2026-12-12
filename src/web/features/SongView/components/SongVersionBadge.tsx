import { Trans, useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { needsRevisionToBecomeOfficial } from "src/lib/song-version-policy";
import { useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Description } from "~/components/ui/description";
import { Badge } from "~/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "~/components/ui/popover";
import { Separator } from "~/components/ui/separator";
import { useSongbookEntry, type UserData } from "~/hooks/use-user-data";
import { useSaveSongbookVersion } from "~/hooks/use-save-songbook-version";
import type { SongData } from "src/lib/songData";
import type { FeedStatus } from "../hooks/useSessionSync";
import { getVersionDetails, type VersionSelection } from "../utils/versionDetails";
import { SONG_SOURCES_PRETTY } from "src/lib/contracts/song-sources";
import { songPanelClassName } from "./songPanel";
import { SongVersionHistory } from "./SongVersionHistory";
import { songVersionsQueryOptions } from "~/services/song-service";
import { useIsOnline } from "~/hooks/use-is-online";
import { versionLabel, versionBadgeLabel } from "~/lib/version-label";
import { refreshSongVersions, versionAction } from "~/services/version-service";
import { selectableVersionIds } from "src/lib/song-selection";
import { songsQueryOptions } from "~/hooks/use-songDB";

interface SongVersionBadgeProps {
  songData: SongData;
  userData?: UserData;
  selection?: VersionSelection;
  feedStatus?: FeedStatus;
}

export function SongVersionBadge({
  songData,
  userData,
  selection,
  feedStatus,
}: SongVersionBadgeProps) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [makingOfficial, setMakingOfficial] = useState(false);
  const save = useSaveSongbookVersion(songData.id, userData?.profile.id);
  const saving = makingOfficial || save.isPending;
  const queryClient = useQueryClient();
  const isOnline = useIsOnline();
  const router = useRouter();
  const { entry } = useSongbookEntry(songData.id, userData?.profile.id, songData.isFavorite);
  // Observe the existing catalog without fetching: availability belongs to the
  // song, so a cached pinned sheet must not freeze an older set of choices.
  const { data: publishedIds } = useQuery({
    ...songsQueryOptions(), enabled: false,
    select: (songs) => songs.find((song) => song.id === songData.id)?.publishedVersionIds,
  });
  // The offline catalog carries published IDs; summaries only add display details.
  const history = useQuery({
    ...songVersionsQueryOptions(songData.id, userData?.profile.id, songData.versionId),
    enabled: open && !!songData.versionId && isOnline,
  });
  const { data: versions, isPending: statusPending } = history;
  const resolvedStatus = versions?.find((version) => version.id === songData.versionId)?.status;
  const details = getVersionDetails(songData, userData, selection, feedStatus, resolvedStatus);
  const notes = details.notes;
  const shown = versions?.find((version) => version.id === songData.versionId);
  const isOfficial = shown?.isCurrent ?? songData.isOfficial === true;
  const label = versionLabel({ label: shown?.label ?? songData.versionLabel, importSourceId: songData.sourceAttribution?.sourceId, isOfficial: isOfficial, versionNumber: shown?.versionNumber ?? songData.versionNumber, createdAt: songData.versionCreatedAt ?? songData.createdAt });

  const badgeLabel = versionBadgeLabel({ label, isOfficial: isOfficial });
  const hasDifferentOfficial = !!entry?.pinnedVersionId && !isOfficial && (songData.officialVersionId === undefined
    ? (publishedIds ?? songData.publishedVersionIds ?? []).some(id => id !== songData.versionId)
    : !!songData.officialVersionId);
  const displayLabel = hasDifferentOfficial ? t`${badgeLabel} · Official version available` : badgeLabel;

  async function makeOfficial() {
    if (!songData.versionId || !shown?.revision) return;
    setMakingOfficial(true);
    try {
      await versionAction(songData.id, songData.versionId, "official", shown.revision);
      await refreshSongVersions(queryClient, songData.id);
      await router.invalidate();
      toast.success(t`Official version selected`);
    } catch (error) { toast.error(error instanceof Error ? error.message : t`Could not select official version`); }
    finally { setMakingOfficial(false); }
  }

  function saveVersion() {
    if (!userData || !songData.versionId || saving || !isOnline) return;
    save.mutate(songData.versionId, { onSuccess: () => setOpen(false) });
  }

  // Unsaved editor previews and external search previews have no version yet.
  const hasChoices = selectableVersionIds({
    song: { ...songData, publishedVersionIds: publishedIds ?? songData.publishedVersionIds }, savedEntry: entry,
    submissions: userData?.submissions,
  }).size > 1;
  const savedStatus = entry?.pinnedVersionId === songData.versionId
    ? resolvedStatus ?? songData.versionStatus
    : entry?.song?.versionStatus;
  const hasSavedUnpublishedVersion = savedStatus === "archived" || savedStatus === "pending" || savedStatus === "rejected";
  const canMakeOfficial = (userData?.profile.isAdmin || userData?.profile.isTrusted) && !isOfficial && songData.versionStatus === "published";
  const needsRevision = needsRevisionToBecomeOfficial(!!songData.sourceAttribution, shown?.revision ?? songData.versionRevision);
  if (!songData.versionId || (!hasChoices && !hasSavedUnpublishedVersion && !selection?.unavailable && !canMakeOfficial)) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Badge
          asChild
          variant="outline"
          className="max-w-full gap-[0.4em] rounded-full border-transparent bg-control-surface/50 px-[0.65em] py-[0.3em] text-[0.55em] leading-normal text-(color:--chord) [&>svg]:size-[1em] cursor-pointer hover:bg-control-hover data-[state=open]:bg-control-hover focus-visible:outline-2 focus-visible:outline-(color:--chord)"
        >
          <button type="button" aria-label={t`Version details: ${displayLabel}`}>
            <span className="min-w-0 whitespace-normal break-words text-left" title={displayLabel}>{displayLabel}</span>
            <ChevronDown aria-hidden="true" className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        </Badge>
      </PopoverTrigger>
      <PopoverContent
        container={typeof document === "undefined" ? undefined : document.fullscreenElement}
        align="end"
        sideOffset={12}
        collisionPadding={16}
        aria-label={t`Song version details`}
        className={`${songPanelClassName} w-80 max-[28rem]:w-[calc(100vw-2rem)] max-w-[calc(100vw-2rem)] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto p-1 text-sm font-normal`}
      >
        <div className="space-y-1">
          <h3 className="px-2 pt-1.5 pb-2 text-xs font-semibold uppercase tracking-wider text-(color:--chord)"><Trans>Version details</Trans></h3>
          <Separator />
          <div className="space-y-1 px-2 py-1.5">
            <p className="font-medium">{label}</p>
            {(shown?.description ?? songData.versionDescription) && <Description>{shown?.description ?? songData.versionDescription}</Description>}
            {hasDifferentOfficial && <Description><Trans>A different version is official. View it below, then select the heart to update your songbook.</Trans></Description>}
          </div>
          <Separator />
          <dl className="space-y-2 px-2 py-1.5 text-xs [&_dt]:text-muted-foreground [&_dd]:break-words">
            {(shown?.author || details.author) && <div className="flex flex-wrap items-baseline gap-x-1"><dt><Trans>Author:</Trans></dt><dd className="first-letter:uppercase">{shown?.author ? shown.author.id === userData?.profile.id ? t({ message: "you", comment: "Shown as 'Author: you'" }) : shown.author.name : details.author}</dd></div>}
            <div className="flex flex-wrap items-baseline gap-x-1"><dt><Trans>Status:</Trans></dt>
            <dd>{details.status ?? (!isOnline ? t`Not downloaded` : statusPending ? t`Loading…` : t`Unavailable`)}{isOfficial && <> · {t({ message: "Official", comment: "Badge for the official version of a song" })}</>}</dd></div>
            <div className="space-y-0.5"><dt><Trans>Shown because</Trans></dt>
            <dd><Description>{details.reason}</Description></dd></div>
            {notes.length > 0 && <div className="space-y-0.5"><dt><Trans>Notes</Trans></dt><dd className="space-y-1">{notes.map((text) => <p key={text}>{text}</p>)}</dd></div>}
            {songData.sourceAttribution && (
              <div className="flex flex-wrap items-baseline gap-x-1">
                <dt><Trans>Source:</Trans></dt>
                <dd>
                    <a
                      href={songData.sourceAttribution.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-(color:--chord) underline underline-offset-2"
                    >
                      {SONG_SOURCES_PRETTY[songData.sourceAttribution.sourceId]}
                    </a>
                </dd>
              </div>
            )}
          </dl>
          <SongVersionHistory
            songId={songData.id}
            shownVersionId={songData.versionId}
            viewerId={userData?.profile.id}
            savedSheet={entry?.song}
            savedVersionId={entry?.pinnedVersionId}
            saving={saving}
            onUse={details.canChoose ? saveVersion : undefined}
            canPreview={details.canPreview}
            history={history}
            isOnline={isOnline}
          />
          {canMakeOfficial && shown?.status === "published" && (needsRevision
            ? <Description><Trans>Save a revision before making this import official.</Trans></Description>
            : <button className="m-2 text-xs text-(color:--chord) underline" disabled={!isOnline || saving} onClick={() => void makeOfficial()}><Trans>Make official</Trans></button>)}

        </div>
      </PopoverContent>
    </Popover>
  );
}
