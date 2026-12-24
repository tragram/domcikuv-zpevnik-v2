import { QueryClient } from "@tanstack/react-query";
import { Link, RouteIds, useLoaderDeps, useParams, useRouter } from "@tanstack/react-router";
import { publicSongbooksQueryOptions, songsQueryOptions } from "~/hooks/use-songDB";
import type { routeTree } from "~/routeTree.gen";
import { SongData } from "src/lib/songData";
import { findOrFetchSong, getCachedSongVersion } from "./song-service";
import {
  favoritesQueryOptions,
  sessionQueryOptions,
  songbookEntriesQueryOptions,
} from "~/hooks/use-user-data";
import { SongbookOverride } from "~/features/SongView/hooks/songTransposeMath";
import PendingComponent from "~/components/PendingComponent";
import { Button } from "~/components/ui/button";
import { accountUserId } from "~/lib/account";
import { errorMessage } from "~/lib/error-message";
import { unavailableSheet } from "~/lib/offline-sheets";
import { getIsOnline, useIsOnline } from "~/hooks/use-is-online";
import { selectSongVersion, type VersionSelection } from "src/lib/song-selection";
import type { SongbookEntryApi, SongDataApi } from "src/lib/contracts/api-types";
import type { Songbook } from "~/types/types";
import { Trans, useLingui } from "@lingui/react/macro";

export const SongLoadingComponent = () => {
  const { t } = useLingui();
  return <PendingComponent title={t`Loading Song`} text={t`Fetching the song from the database...`} />;
};

// Online navigation revalidates the sheet; offline cached sheets open immediately.
export const SongPendingComponent = () => {
  const isOnline = useIsOnline();
  if (!isOnline) return null;
  return <SongLoadingComponent />;
};

type SongLoaderErrorComponentProps = {
  from: RouteIds<typeof routeTree>;
  error: unknown;
};

export const SongLoaderErrorComponent = ({
  from,
  error,
}: SongLoaderErrorComponentProps) => {
  const { t } = useLingui();
  const router = useRouter();
  const params = useParams({ from }) as { songId: string };
  const deps = useLoaderDeps({ from }) as { version?: string };
  const songId = params.songId;
  const version = deps.version;
  // Only a 403/404 says something about the song. Anything else means that we
  // couldn't find out, so the song may well exist and trying again can help.
  const status = unavailableSheet(error) ? error.status : undefined;

  return (
    <div className="flex flex-col items-center justify-center h-screen p-4">
      <div className="gap-4 outline-4 outline-primary p-6 rounded-xl">
        <p className="text-lg text-primary">
          {status === 404 ? t`Song not found`
            : status === 403 ? t`You don’t have access to this song`
            : t`Couldn’t load the song`}
        </p>
        <p className="text-sm">
          {status !== 404
            ? errorMessage(error)
            : version
              ? <Trans>The song with ID “{songId}” (version {version}) could not be found.</Trans>
              : <Trans>The song with ID “{songId}” could not be found.</Trans>}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {!status && (
            <Button onClick={() => void router.invalidate()}><Trans>Try again</Trans></Button>
          )}
          <Button variant="outline" asChild>
            <Link to="/"><Trans>Back to songbook</Trans></Link>
          </Button>
        </div>
      </div>
    </div>
  );
};
type SongLoaderDeps = {
  version?: string;
  // Owner userId when the song is opened from someone else's songbook.
  songbook?: string;
};

// Define the loader params type
type SongLoaderParams = {
  songId: string;
};

type SongLoaderContext = {
  queryClient: QueryClient;
};

// Define the loader return type
export type SongLoaderData = {
  songData: SongData;
  songId: string;
  versionId?: string;
  // The songbook owner's saved key/capo, when browsing their songbook.
  personalizationOverride?: SongbookOverride;
  versionSelection: VersionSelection;
};

const songLoader = async ({
  context,
  params,
  deps,
  editing = false,
}: {
  editing?: boolean;
  context: SongLoaderContext;
  params: SongLoaderParams;
  deps: SongLoaderDeps;
}): Promise<SongLoaderData> => {
  const queryClient = context.queryClient;

  const canonicalSongs = queryClient.getQueryData<SongDataApi[]>(songsQueryOptions().queryKey) ?? [];
  const official = canonicalSongs.find((song) => song.id === params.songId);
  const localBrowse = !!official && !editing && !deps.version && !deps.songbook;
  // Personal context can finish syncing in the background during ordinary browsing.
  // ensureQueryData reads restored data immediately, fetching only on a miss.
  if (!localBrowse && !deps.version && !deps.songbook) {
    await queryClient.ensureQueryData(sessionQueryOptions()).catch(() => undefined);
  }
  const viewerId = accountUserId(queryClient);
  let favorites = viewerId
    ? queryClient.getQueryData<SongbookEntryApi[]>(favoritesQueryOptions(viewerId).queryKey)
    : undefined;
  if (!localBrowse && viewerId && !deps.version && (!deps.songbook || deps.songbook === viewerId)) {
    favorites = await queryClient.ensureQueryData(favoritesQueryOptions(viewerId)).catch(() => favorites);
  }
  const ownEntry = (favorites ?? []).find((entry) => entry.songId === params.songId);
  let songbook: Parameters<typeof selectSongVersion>[0]["songbook"];
  if (deps.songbook && !deps.version) {
    const entries = deps.songbook === viewerId ? favorites
      : await queryClient.ensureQueryData(songbookEntriesQueryOptions(deps.songbook));
    songbook = {
      entry: entries?.find((entry) => entry.songId === params.songId),
      ownerName: queryClient.getQueryData<Songbook[]>(publicSongbooksQueryOptions().queryKey)
        ?.find((book) => book.user === deps.songbook)?.name,
    };
  }
  const selected = selectSongVersion({
    official,
    ownEntry, songbook, versionId: deps.version,
  });
  const pinnedId = selected.pinnedVersionId ?? undefined;
  const candidates = selected.sheet ? [selected.sheet] : [];
  const cachedPin = pinnedId ? getCachedSongVersion(queryClient, params.songId, pinnedId, candidates) : undefined;
  const online = getIsOnline();
  const missingOfflinePin = !online && !!pinnedId && !cachedPin;
  const requestedId = deps.version ?? (missingOfflinePin ? undefined : pinnedId);
  const sheets = missingOfflinePin ? canonicalSongs : candidates;
  let songData: SongData;
  try {
    const downloaded = !editing && !deps.version && !(import.meta.env.DEV && online)
      ? (pinnedId ? (missingOfflinePin ? official : cachedPin) : selected.sheet) : undefined;
    songData = downloaded ? (downloaded instanceof SongData ? downloaded : new SongData(downloaded))
      : await findOrFetchSong(sheets, params.songId, requestedId, queryClient);
  } catch (error) {
    if (unavailableSheet(error)) {
      // Saved choices may have been withdrawn since the book was cached. Exact
      // links still fail honestly; personal/book navigation can show official.
      if (deps.version || !pinnedId) throw error;
      songData = await findOrFetchSong(canonicalSongs, params.songId, undefined, queryClient)
        .catch((officialError: unknown) => {
          if (editing || !official || unavailableSheet(officialError)) throw officialError;
          return new SongData(official);
        });
    } else {
      // The server gave no answer about the sheet, so do the same as offline.
      // Editing still needs the current revision, or saving would conflict.
      const local = editing ? undefined
        : (requestedId && getCachedSongVersion(queryClient, params.songId, requestedId, candidates))
          || (deps.version ? undefined : official);
      if (!local) throw error;
      songData = local instanceof SongData ? local : new SongData(local);
    }
  }
  songData.isFavorite = !!ownEntry;
  const versionSelection: VersionSelection = { source: selected.source };
  if (selected.source === "songbook") versionSelection.ownerName = selected.ownerName;
  if (selected.source === "saved" || selected.source === "songbook") {
    versionSelection.unavailable = !!selected.pinnedVersionId && songData.versionId !== selected.pinnedVersionId;
  }

  return {
    songData,
    songId: params.songId,
    versionId: deps.version,
    personalizationOverride: selected.personalizationOverride,
    versionSelection,
  };
};

export default songLoader;
