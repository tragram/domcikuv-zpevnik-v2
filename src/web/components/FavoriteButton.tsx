import { PopoverClose } from "@radix-ui/react-popover";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Asterisk, Heart } from "lucide-react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import client from "src/worker/api-client";
import type { SongbookEntryApi } from "src/lib/contracts/api-types";
import { useIsOnline } from "~/hooks/use-is-online";
import { useSaveSongbookVersion } from "~/hooks/use-save-songbook-version";
import { makeApiRequest } from "src/lib/contracts/jsend";
import {
  addEntry,
  confirmSongbookChange,
  favoritesQueryOptions,
  removeEntry,
  showSongbookChange,
  useSongbookEntry,
} from "~/hooks/use-user-data";
import { isLoginExpired } from "~/lib/account";
import { showLoginExpired } from "~/lib/login-expired";
import { cn } from "~/lib/utils";
import { SongData } from "src/lib/songData";
import { songPanelClassName } from "~/features/SongView/components/songPanel";
import { KeyCapo } from "~/features/SongView/hooks/songTransposeMath";
import { getUnsavedKeyCapo } from "~/features/SongView/hooks/useSongTranspose";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

const songbookActionClassName = "h-auto min-h-8 min-w-0 rounded-full bg-control-surface px-2 py-1 text-center text-xs leading-tight whitespace-normal text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary";

/**
 * Shared add/remove-favorite mutation with optimistic cache updates. Used by
 * both the heart button and the "songbook" menu entry, so the toggle behaves
 * identically wherever it's triggered.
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
  const queryKey = favoritesQueryOptions(userId).queryKey;

  // Membership is read from the live favorites cache (not the song's frozen
  // loader snapshot), so revalidation and optimistic changes update the heart
  // immediately.
  const { entry, isFavorite } = useSongbookEntry(song.id, userId, song.isFavorite);

  // Both the song heart and the version picker save the displayed version ID.
  const pinnedVersionId = song.versionId;

  const addMutationKey = ["add-favorite", userId];
  const addFavorite = useMutation({
    mutationKey: addMutationKey,
    meta: { showsOwnError: true },
    mutationFn: (keyCapo: KeyCapo) => makeApiRequest(() =>
      client.api.favorites.$post({
        json: { songId: song.id, ...keyCapo, pinnedVersionId },
      }),
    ),
    onMutate: async (keyCapo) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<SongbookEntryApi[]>(queryKey);
      showSongbookChange(queryClient, userId, addEntry({
        songId: song.id,
        pinnedVersionId: pinnedVersionId ?? null,
        ...keyCapo,
      }));
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(queryKey, ctx.previous);
      toast.error(t`Failed to add to songbook`);
    },
    // The reload also saves the change on the device, with the sheet if it needs one.
    // Liking several songs quickly reloads the songbook once, after the last one.
    // Also runs on errors: a rollback can drop likes made after the failed one.
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: addMutationKey }) > 1) return;
      return queryClient.invalidateQueries({ queryKey, refetchType: "all" });
    },
  });

  const removeFavorite = useMutation({
    meta: { showsOwnError: true },
    mutationFn: () => makeApiRequest(() =>
      client.api.favorites.$delete({ json: { songId: song.id } }),
    ),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<SongbookEntryApi[]>(queryKey);
      showSongbookChange(queryClient, userId, removeEntry(song.id));
      return { previous };
    },
    onSuccess: () => confirmSongbookChange(queryClient, userId, removeEntry(song.id)),
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(queryKey, ctx.previous);
      toast.error(t`Failed to remove from songbook`);
    },
  });

  return {
    isFavorite,
    pinnedVersionId: entry?.pinnedVersionId,
    isLoading: addFavorite.isPending || removeFavorite.isPending,
    toggle: () => {
      if (isLoginExpired(queryClient)) showLoginExpired();
      else if (isFavorite) removeFavorite.mutate();
      else addFavorite.mutate(personalization ?? getUnsavedKeyCapo(song));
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
  const isOnline = useIsOnline();
  const { isFavorite, pinnedVersionId, isLoading, toggle } = useToggleFavorite(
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
              <Heart className={cn(iconClassName, "text-primary")} />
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
              <Button asChild size="sm" variant="ghost" className={songbookActionClassName}>
                <Link to="/song/$songId" params={{ songId: song.id }} search={{ version: savedVersionId }}>
                  <Trans>View saved version</Trans>
                </Link>
              </Button>
            </PopoverClose>
            {canSaveDisplayedVersion && song.versionId && (
              <SaveDisplayedVersionButton songId={song.id} userId={userId} versionId={song.versionId} isOnline={isOnline} />
            )}
          </div>
        </PopoverContent>
      </Popover>
    );
  }

  const label = !isOnline
    ? t`Unavailable offline`
    : isFavorite
      ? t`Remove from favorites`
      : t`Add to favorites`;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle();
      }}
      disabled={isLoading || !isOnline}
      className={cn(
        controlClassName,
        "transition-transform hover:scale-110",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100",
      )}
      title={label}
      aria-label={label}
    >
      <Heart
        aria-hidden="true"
        className={cn(
          "transition-colors",
          iconClassName,
          isLoading && "animate-pulse",
          isFavorite
            ? "fill-current text-primary"
            : "text-primary dark:text-muted-foreground dark:hover:text-primary",
        )}
      />
    </button>
  );
};

function SaveDisplayedVersionButton({ songId, userId, versionId, isOnline }: {
  songId: string;
  userId: string;
  versionId: string;
  isOnline: boolean;
}) {
  const save = useSaveSongbookVersion(songId, userId);
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className={cn(songbookActionClassName, "bg-accent")}
      disabled={!isOnline || save.isPending}
      aria-busy={save.isPending}
      onClick={() => save.mutate(versionId)}
    >
      {save.isPending ? <Trans>Saving…</Trans> : <Trans>Save this version</Trans>}
    </Button>
  );
}
