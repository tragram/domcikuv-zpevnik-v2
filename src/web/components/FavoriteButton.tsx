import { PopoverClose } from "@radix-ui/react-popover";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Asterisk, Heart } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { toast } from "sonner";
import type { SongbookEntryApi } from "src/lib/contracts/api-types";
import { useSaveSongbookVersion } from "~/hooks/use-save-songbook-version";
import { useSongbookEntry } from "~/hooks/use-user-data";
import { changeSongbook } from "~/lib/songbook-changes";
import { cn } from "~/lib/utils";
import { SongData } from "src/lib/songData";
import { songPanelClassName } from "~/features/SongView/components/songPanel";
import { KeyCapo } from "~/features/SongView/hooks/songTransposeMath";
import { getUnsavedKeyCapo } from "~/features/SongView/hooks/useSongTranspose";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

const songbookActionClassName = "h-auto min-h-8 min-w-0 rounded-full px-2 py-1 text-center text-xs leading-tight whitespace-normal focus-visible:outline-2 focus-visible:outline-ring";

// A thin outline in light mode; it is dark there, and in dark mode the same color as the fill.
const heartClassName = cn("stroke-[1.5] dark:stroke-2 hc:stroke-2");

type KeyCapoVersion = Pick<SongbookEntryApi, "keyIndex" | "capo" | "pinnedVersionId">;

/**
 * Adds the song to the songbook or removes it. Used by both the heart button and
 * the "songbook" menu entry, so the toggle behaves identically wherever it's
 * triggered.
 */
export function useToggleFavorite(
  song: SongData,
  userId: string,
  // Key/capo to capture when the song is added to the songbook. Defaults to what
  // opening the song on this device would show (used by lists).
  personalization?: KeyCapo,
) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  // Membership is read from the live songbook (not the song's frozen loader
  // snapshot), so every change updates the heart immediately.
  const { entry, isFavorite } = useSongbookEntry(song.id, userId, song.isFavorite);

  const toastId = `songbook-removed-${song.id}`;
  const add = (saved: KeyCapoVersion) =>
    void changeSongbook(queryClient, userId, { songId: song.id, kind: "add", ...saved });
  // Both the song heart and the version picker save the displayed version ID.
  const displayed = () =>
    ({ pinnedVersionId: song.versionId ?? null, ...(personalization ?? getUnsavedKeyCapo(song)) });

  const remove = () => {
    // Removing the song also forgets its saved key, capo and version.
    const saved = entry
      ? { pinnedVersionId: entry.pinnedVersionId, keyIndex: entry.keyIndex, capo: entry.capo }
      : displayed();
    void changeSongbook(queryClient, userId, { songId: song.id, kind: "remove" });
    toast(t`Removed from your songbook`, {
      id: toastId,
      description: (
        <>
          <p>{song.title}</p>
          <p>{t`Its key and capo will no longer be synced between your devices.`}</p>
        </>
      ),
      action: { label: t`Undo`, onClick: () => add(saved) },
    });
  };

  return {
    isFavorite,
    pinnedVersionId: entry?.pinnedVersionId,
    toggle: () => {
      if (isFavorite) return remove();
      // An older "Undo" would overwrite what is being saved now.
      toast.dismiss(toastId);
      add(displayed());
    },
  };
}

interface FavoriteButtonProps {
  song: SongData;
  userId: string;
  className?: string;
  iconClassName?: string;
  showSavedVersionPrompt?: boolean;
  canSaveDisplayedVersion?: boolean;
  // Key/capo to capture when adding to the songbook (song view only).
  personalization?: KeyCapo;
}

export const FavoriteButton = ({
  song,
  userId,
  className = "",
  iconClassName = "h-6 w-6",
  showSavedVersionPrompt = false,
  canSaveDisplayedVersion = true,
  personalization,
}: FavoriteButtonProps) => {
  const { t } = useLingui();
  const { isFavorite, pinnedVersionId, toggle } = useToggleFavorite(
    song,
    userId,
    personalization,
  );
  const savedVersionId = showSavedVersionPrompt && pinnedVersionId !== song.versionId
    ? pinnedVersionId
    : undefined;
  const controlClassName = cn(
    "favorite-button relative flex items-center justify-center p-2",
    className,
  );

  if (savedVersionId) {
    const label = t`A different version is saved in your songbook`;
    return (
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className={cn(controlClassName, "group/favorite")} title={label} aria-label={label}>
            <span aria-hidden="true" className="pointer-events-none relative flex motion-safe:transition-transform motion-safe:group-hover/favorite:scale-110">
              <Heart className={cn(heartClassName, iconClassName, "text-primary")} />
              <Asterisk className="absolute right-0 top-0 size-[0.85em] rounded-full bg-background p-px text-primary" />
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={12}
          collisionPadding={16}
          container={typeof document === "undefined" ? undefined : document.fullscreenElement}
          aria-label={t`Saved songbook version`}
          className={cn(songPanelClassName, "w-80 max-w-[calc(100vw-2rem)] space-y-2.5 p-3 text-sm font-normal")}
        >
          <p><Trans>Your songbook has a different version of this song.</Trans></p>
          <div className="grid auto-cols-fr grid-flow-col gap-2">
            <PopoverClose asChild>
              <Button asChild size="sm" variant="outline" className={songbookActionClassName}>
                <Link to="/song/$songId" params={{ songId: song.id }} search={{ version: savedVersionId }}>
                  <Trans>View saved version</Trans>
                </Link>
              </Button>
            </PopoverClose>
            {canSaveDisplayedVersion && song.versionId && (
              <SaveDisplayedVersionButton songId={song.id} userId={userId} versionId={song.versionId} />
            )}
          </div>
        </PopoverContent>
      </Popover>
    );
  }

  const label = isFavorite ? t`Remove from favorites` : t`Add to favorites`;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle();
      }}
      className={cn(controlClassName, "transition-transform hover:scale-110")}
      title={label}
      aria-label={label}
    >
      <Heart
        aria-hidden="true"
        className={cn(
          "transition-colors",
          heartClassName,
          iconClassName,
          isFavorite
            ? "fill-brand text-primary hc:fill-current"
            : "text-primary dark:text-muted-foreground dark:hover:text-primary hc:text-muted-foreground hc:hover:text-primary",
        )}
      />
    </button>
  );
};

function SaveDisplayedVersionButton({ songId, userId, versionId }: {
  songId: string;
  userId: string;
  versionId: string;
}) {
  const save = useSaveSongbookVersion(songId, userId);
  return (
    <Button
      type="button"
      size="sm"
      className={songbookActionClassName}
      onClick={() => void save(versionId)}
    >
      <Trans>Save this version</Trans>
    </Button>
  );
}
