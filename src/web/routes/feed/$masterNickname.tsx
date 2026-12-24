import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { UserData, useUserData } from "src/web/hooks/use-user-data";
import { API } from "src/worker/api-client";

import { ApiException } from "src/lib/contracts/jsend";
import type { SessionSyncState } from "src/lib/contracts/session-sync";
import { OfflineNotice } from "~/components/OfflineIndicator";
import { Button } from "~/components/ui/button";
import { useIsOnline } from "~/hooks/use-is-online";
import { errorMessage } from "~/lib/error-message";
import { useMasterRelay } from "~/features/SongView/hooks/useMasterRelay";
import { useShareSessionToggle } from "~/features/SongView/hooks/useShareSessionToggle";
import SongView from "~/features/SongView/SongView";
import { feedSongQueryOptions } from "~/services/feed-song";
import { fetchFeed } from "~/services/song-service";

export const Route = createFileRoute("/feed/$masterNickname")({
  component: RouteComponent,
  loader: async ({ context, params }) => {
    // A live feed is online-only, but don't let an offline/failed initial fetch
    // error the whole route — render with no live state and let the component
    // show a graceful offline message (and reconnect when back online).
    // An unknown nickname is final, though: there is nobody to wait for.
    let unknownUser = false;
    const liveState = await fetchFeed(params.masterNickname).catch((error: unknown) => {
      unknownUser = error instanceof ApiException && error.status === 404;
      return undefined;
    });
    return {
      masterNickname: params.masterNickname,
      unknownUser,
      liveState,
      api: context.api,
    };
  },
});

function RouteComponent() {
  const { liveState, masterNickname, unknownUser, api } = Route.useLoaderData();

  const { userData } = useUserData();
  if (unknownUser) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 p-4 text-center">
        <p className="text-lg"><Trans>There’s no user with the nickname “{masterNickname}”.</Trans></p>
        <Button variant="outline" asChild>
          <Link to="/"><Trans>Back to songbook</Trans></Link>
        </Button>
      </div>
    );
  }
  return (
    <FeedView
      masterNickname={masterNickname}
      liveState={liveState}
      userData={userData}
      api={api}
    />
  );
}

type FeedViewProps = {
  liveState?: SessionSyncState;
  masterNickname: string;
  userData: UserData;
  api: API;
};

function FeedView({ liveState, masterNickname, userData, api }: FeedViewProps) {
  const { t } = useLingui();
  // The user's own identity — needed for relay and loop detection. Sessions are
  // addressed by nickname only, so a user without one cannot relay (they have no
  // own feed URL); the relay hook falls back to plain following.
  const ownNickname = userData?.profile?.nickname ?? undefined;
  const ownMasterId = userData?.profile?.id ?? undefined;

  // Relay is enabled only when the user has sharing turned on in their song view
  const { shareSession } = useShareSessionToggle();

  // useMasterRelay subsumes plain useSessionSync:
  //   • When shareEnabled=false (or isSelf) it behaves as a regular follower.
  //   • When shareEnabled=true it opens a second (downstream) WS to relay the
  //     target's content to the user's own followers, with full loop detection.
  const { feedStatus } = useMasterRelay({
    targetNickname: masterNickname,
    ownNickname,
    ownMasterId,
    shareEnabled: shareSession,
    initialState: liveState,
  });

  const navigate = useNavigate();
  const isOnline = useIsOnline();

  // Follow URL nickname redirects (e.g. if the master's profile changes)
  const currentMasterNickname = feedStatus.sessionState?.masterNickname;
  useEffect(() => {
    if (currentMasterNickname && currentMasterNickname !== masterNickname) {
      navigate({
        to: "/feed/$masterNickname",
        params: { masterNickname: currentMasterNickname },
        replace: true,
      });
    }
  }, [currentMasterNickname, masterNickname, navigate]);

  const currentSongId = feedStatus.sessionState?.songId;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentSongId]);
  const { data: songData, error: songError, isFetching, refetch } = useQuery(
    feedSongQueryOptions(api, feedStatus.sessionState),
  );

  if (!feedStatus.sessionState) {
    // Offline there's nothing to connect to — say so instead of spinning forever.
    if (!isOnline) {
      return (
        <OfflineNotice
          title={t`You’re offline`}
          description={t`Following ${masterNickname}’s live sharing needs an internet connection. It’ll reconnect automatically once you’re back online.`}
        />
      );
    }
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center space-y-2">
          <p className="text-lg"><Trans>Connecting to live sharing...</Trans></p>
          {!feedStatus.isConnected && feedStatus.retryAttempt > 2 && (
            <p className="text-xs text-muted-foreground">
              <Trans>Having trouble connecting but I’ll keep trying in the background. ;-)</Trans>
            </p>
          )}
        </div>
      </div>
    );
  }

  if (!songData && songError && feedStatus.sessionState.songId) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 p-4 text-center">
        <p className="text-lg"><Trans>Couldn’t load the song {masterNickname} is playing.</Trans></p>
        <p className="text-sm text-muted-foreground">{errorMessage(songError)}</p>
        <Button disabled={isFetching} onClick={() => void refetch()}><Trans>Try again</Trans></Button>
      </div>
    );
  }

  if (!songData || !feedStatus.sessionState.songId) {
    const isEnded =
      !feedStatus.sessionState.isMasterConnected &&
      feedStatus.sessionState.songId === null;

    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center space-y-2">
          <p className="text-lg">
            {isEnded
              ? t`${masterNickname} stopped sharing.`
              : t`Waiting for ${masterNickname} to select a song...`}
          </p>
          {!feedStatus.isConnected && !isEnded && (
            <p className="text-sm text-warning">
              <Trans>Connection lost — attempting to reconnect...</Trans>
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <SongView songData={songData} userData={userData} feedStatus={feedStatus} />
  );
}
