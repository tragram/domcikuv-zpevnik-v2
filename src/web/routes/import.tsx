import {
  createFileRoute,
  Link,
  redirect,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { externalSearchResultSchema } from "src/lib/contracts/external-search-schema";
import PendingComponent from "~/components/PendingComponent";
import { Button } from "~/components/ui/button";
import { ApiException, makeApiRequest } from "src/lib/contracts/jsend";
import { getIsOnline } from "~/hooks/use-is-online";
import { useQueryStore } from "~/features/SongList/searchStore";
import { songQueryKeys } from "~/services/song-query-keys";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";

class ImportError extends Error {
  songId?: string;

  constructor(message: string, songId?: string) {
    super(message);
    this.songId = songId;
  }
}

export const Route = createFileRoute("/import")({
  validateSearch: (search) => externalSearchResultSchema.parse(search),
  pendingMs: 0,
  pendingMinMs: 2000,
  loaderDeps: ({ search }) => ({ search }),
  loader: async ({ context, preload, deps: { search } }) => {
    if (preload) {
      return;
    }

    // Importing pulls a song from an external site through the server — pure
    // network. Fail fast offline with a clear message instead of a generic error.
    if (!getIsOnline()) {
      throw new ImportError(
        t`You’re offline — importing a song needs an internet connection.`,
      );
    }

    try {
      const data = await makeApiRequest(
        () =>
          context.api.songs.external.import.$post({
            json: search,
          }),
        t`Failed to import song`,
      );
      await Promise.all([
        context.queryClient.invalidateQueries({ queryKey: songQueryKeys.catalog }),
        context.queryClient.invalidateQueries({ queryKey: songQueryKeys.favorites }),
        context.queryClient.invalidateQueries({ queryKey: songQueryKeys.pendingSongs }),
      ]);

      throw redirect({
        to: "/song/$songId",
        params: { songId: data.songId },
        search: { version: data.versionId },
        state: { externalImportPreview: true },
      });
    } catch (error) {
      if (error instanceof Response) {
        throw error;
      }

      if (error instanceof ApiException) {
        let userMessage = error.message;
        let songId: string | undefined;

        if (error.status === 401) {
          userMessage = t`You must be logged in to import songs`;
        } else if (error.status === 422) {
          userMessage = t`This song already exists in the database`;
          if (error.code && typeof error.code === "string") {
            songId = error.code;
          }
        } else if (error.status === 502) {
          userMessage = t`Failed to fetch song from source website`;
        } else if (error.status === 500) {
          userMessage = t`Could not extract lyrics from the source`;
        }

        throw new ImportError(userMessage, songId);
      }

      throw error;
    }
  },
  pendingComponent: ImportPendingComponent,
  errorComponent: ImportErrorComponent,
});

function ImportPendingComponent() {
  return (
    <PendingComponent
      title={t`Importing Song`}
      text={t`Please wait while the lyrics are being fetched...`}
    />
  );
}

function ImportErrorComponent({ error }: ErrorComponentProps) {
  const songId = error instanceof ImportError ? error.songId : undefined;
  const canReturnToSearch = useQueryStore((state) => state.externalSearchTriggered);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4">
      <div className="max-w-md w-full outline-primary outline-2 rounded-lg shadow-lg p-6">
        <h1 className="text-2xl font-bold text-primary"><Trans>Import Failed</Trans></h1>
        <p className="text-700 mb-6">{error.message}</p>

        <div className="flex flex-wrap gap-2">
          {(canReturnToSearch || !songId) && (
            <Button variant="outline" asChild>
              <Link to="/" replace={canReturnToSearch}>
                {canReturnToSearch ? <Trans>Back to search</Trans> : <Trans>Back to Home</Trans>}
              </Link>
            </Button>
          )}
          {songId && (
            <Button variant="outline" asChild>
              <Link to="/song/$songId" params={{ songId }}>
                <Trans>Go to Existing Song</Trans>
              </Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
