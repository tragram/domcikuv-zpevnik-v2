import { formatArtists } from "src/lib/artists";
import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CloudSync } from "lucide-react";
import { useEffect, useState } from "react";
import type { UserData } from "~/hooks/use-user-data";
import { DropdownMenuSeparator } from "~/components/ui/dropdown-menu";
import { CompactItem } from "~/components/RichDropdown";
import { ToolbarMenu } from "~/components/ToolbarMenu";
import type { FeedStatus } from "~/features/SongView/hooks/useSessionSync";
import { useViewSettingsStore } from "~/features/SongView/hooks/viewSettingsStore";
import ShareSongButton from "~/features/SongView/components/ShareSongButton";
import { activeSessionsQueryOptions } from "~/hooks/use-active-sessions";
import type { SongDB } from "~/types/types";
import { AvatarWithFallback } from "src/web/components/ui/avatar";
import { SetNicknameDialog } from "src/web/features/SongView/components/SetNicknameDialog";

interface SessionViewProps {
  isOnline: boolean;
  songDB: SongDB;
  userData: UserData;
  /** On the page of a song. */
  songId?: string;
  feedStatus?: FeedStatus;
}

/** The menu for live sharing: who shares now, and your own sharing. */
const SessionView = ({ isOnline, songDB, userData, songId, feedStatus }: SessionViewProps) => {
  const { t } = useLingui();
  const [isOpen, setIsOpen] = useState(false);
  const [nicknameDialogOpen, setNicknameDialogOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  const queryClient = useQueryClient();
  const { data: sessions, isPending } = useQuery({
    ...activeSessionsQueryOptions(),
    // On the list, the button shows whether anyone is sharing.
    enabled: isOnline && (isOpen || !songId),
    refetchInterval: isOpen ? 10_000 : false,
  });
  const activeSessions = sessions?.map((session) => ({
    ...session,
    song: songDB.songs.find((song) => song.id === session.songId),
  }));

  const shareSession = useViewSettingsStore((state) => state.shareSession);

  useEffect(() => {
    if (!isOpen) return;

    // Visual timer tick: updates the "ago" text every second
    const clockInterval = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);

    return () => clearInterval(clockInterval);
  }, [isOpen]);

  // Handle the initial state updates when the user clicks the dropdown
  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    if (open) {
      setCurrentTime(Date.now());
      // Always refetch on open: prefetchQuery would no-op while the cached list
      // is still "fresh", showing a list that predates a just-started session.
      if (isOnline)
        void queryClient.invalidateQueries({
          queryKey: activeSessionsQueryOptions().queryKey,
        });
    }
  };

  const getTimeSince = (date: Date) => {
    const diff = currentTime - new Date(date).getTime();
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (hours > 0) {
      return `${hours}h`;
    } else if (minutes > 0) {
      return `${minutes}m`;
    } else {
      return `${seconds}s`;
    }
  };

  const isSharing = shareSession && !!userData?.profile.nickname && !userData.loginExpired;
  const active = songId ? isSharing : !!activeSessions?.length;

  return (
    <>
    <ToolbarMenu
      open={isOpen}
      onOpenChange={handleOpenChange}
      icon={<CloudSync />}
      label={t`Live sharing`}
      disabled={!isOnline}
      isActive={active}
    >
      <ShareSongButton
        feedStatus={feedStatus}
        userData={userData}
        songId={songId}
        onEditNickname={() => setNicknameDialogOpen(true)}
      />
      <CompactItem.Header><Trans>Active sessions</Trans></CompactItem.Header>
      <DropdownMenuSeparator />
      {!activeSessions && isPending && (
        <div className="px-2 py-2 text-sm text-muted-foreground">
          <Trans>Loading sessions…</Trans>
        </div>
      )}
      {!activeSessions && !isPending && (
        <div className="px-2 py-2 text-sm text-destructive">
          <Trans>Failed to load sessions</Trans>
        </div>
      )}
      {activeSessions?.length === 0 && (
        <div className="px-2 py-2 text-sm text-muted-foreground">
          <Trans>No active sessions</Trans>
        </div>
      )}
      {activeSessions && activeSessions.length > 0 && (
        <div className="max-h-64 overflow-y-auto pr-1">
          {activeSessions.map((session) => (
            <Link
              key={session.masterId}
              to="/feed/$masterNickname"
              params={{ masterNickname: session.nickname }}
              onClick={() => setIsOpen(false)}
              className="block"
            >
              <div className="flex items-center gap-3 w-full min-w-0 rounded-md px-2 py-2 hover:bg-accent transition-colors">
                <AvatarWithFallback
                  avatarSrc={session.avatar}
                  fallbackStr={session.nickname}
                  avatarClassName="h-7 w-7 flex-shrink-0"
                  fallbackClassName="text-xs"
                />
                <div className="flex items-center gap-3 min-w-0 flex-1 justify-between">
                  <div className="truncate text-sm w-[6rem] flex-shrink-0">
                    {session.nickname}
                  </div>
                  <div className="text-xs text-muted-foreground hidden xs:flex flex-col flex-1 min-w-0 text-center">
                    {session.song && (
                      <>
                        <div className="truncate">
                          {formatArtists(session.song.artist)}
                        </div>
                        <div className="truncate">
                          {session.song.title}
                        </div>
                      </>
                    )}
                  </div>
                  <div className="text-xs text-primary w-[2rem] flex-shrink-0 text-center">
                    <TimeAgo since={getTimeSince(session.timestamp)} />
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </ToolbarMenu>
    <SetNicknameDialog
      open={nicknameDialogOpen}
      onOpenChange={setNicknameDialogOpen}
    />
    </>
  );
};

// "5m / ago" on two lines; the word order differs by language ("před / 5m").
function TimeAgo({ since }: { since: string }) {
  return <Trans>{since}<br />ago</Trans>;
}

export default SessionView;
