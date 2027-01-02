import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import {
  CloudOff,
  Fullscreen,
  Heart,
  Pencil,
  Undo2,
  Play,
} from "lucide-react";
import { useState, type FC } from "react";
import type { FullScreenHandle } from "react-full-screen";
import { useMediaQuery } from "usehooks-ts";

import RandomSong from "~/components/RandomSong";
import { CompactItem } from "~/components/RichDropdown";
import ToolbarBase from "~/components/ToolbarBase";
import { ToolbarSettings } from "~/components/ToolbarSettings";
import { AvatarWithFallback } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "~/components/ui/dropdown-menu";
import { useToggleFavorite } from "~/components/FavoriteButton";
import SessionView from "~/features/SongList/Toolbar/SessionView";
import { useIsOnline } from "~/hooks/use-is-online";
import { useSongDB } from "~/hooks/use-songDB";
import { youtubeWatchUrl } from "src/lib/youtube";
import { SongData } from "src/lib/songData";
import ShareSongButton from "../components/ShareSongButton";
import { SetNicknameDialog } from "../components/SetNicknameDialog";
import { YoutubeMiniPlayer } from "../components/YoutubeMiniPlayer";
import { useScrollHandler } from "../hooks/useScrollHandler";
import { FeedStatus } from "../hooks/useSessionSync";
import { useViewSettingsStore } from "../hooks/viewSettingsStore";
import { LayoutPresetSwitch } from "./LayoutSettings";
import { SongSettingsMenu } from "./songSettings";
import { KeyMenu, KeyRow } from "./TransposeSettings";
import { UserData } from "src/web/hooks/use-user-data";
import { SongTranspose } from "../hooks/songTransposeMath";

interface ToolbarProps {
  songData: SongData;
  userData: UserData;
  transpose: SongTranspose;
  feedStatus: FeedStatus | undefined;
  fullScreenHandle: FullScreenHandle;
}

// Room for the buttons with menus. Below it, the same things are in the settings menu.
const MENU_BUTTONS_QUERY = "(min-width: 640px)";
// Room for all keys at once. Below it, they are in a menu.
const KEY_ROW_QUERY = "(min-width: 1200px)";

export const Toolbar: FC<ToolbarProps> = ({
  songData,
  userData,
  transpose,
  feedStatus,
  fullScreenHandle,
}) => {
  const { t } = useLingui();
  const isOnline = useIsOnline();
  const hasMenuButtons = useMediaQuery(MENU_BUTTONS_QUERY);
  const hasKeyRow = useMediaQuery(KEY_ROW_QUERY);
  const { isFavorite, toggle: toggleFavorite } = useToggleFavorite(
    songData,
    userData?.profile.id ?? "",
    transpose.songbookPersonalization,
  );
  const [isYoutubeMiniPlayerOpen, setIsYoutubeMiniPlayerOpen] =
    useState(false);
  const youtubeTitle = !songData.youtubeId
    ? t`No YouTube video`
    : isYoutubeMiniPlayerOpen
      ? t`Close picture-in-picture`
      : t`Watch in picture-in-picture`;
  const fitScreenMode = useViewSettingsStore((state) => state.layout.fitScreenMode);
  const { isToolbarVisible } = useScrollHandler(fitScreenMode);
  const { songDB } = useSongDB(userData);
  const [nicknameDialogOpen, setNicknameDialogOpen] = useState(false);

  return (
    <div className="absolute top-0 w-full">
      <ToolbarBase isVisible={isToolbarVisible}>
        <Button size="icon" variant="circular" asChild>
          <Link to="/" aria-label={t`Back to songbook`}>
            <Undo2 />
          </Link>
        </Button>

        {hasMenuButtons && (
          <>
            <SongSettingsMenu group="layout" />
            {!hasKeyRow && <KeyMenu {...transpose} />}
            <SongSettingsMenu group="chords" />
          </>
        )}
        <LayoutPresetSwitch fullScreenHandle={fullScreenHandle} />
        {hasKeyRow && <KeyRow {...transpose} />}
        {!hasMenuButtons && <KeyMenu {...transpose} />}

        <Button
          size="icon"
          variant="circular"
          className="hidden lg:inline-flex"
          disabled={!songData.youtubeId}
          isActive={!!songData.youtubeId && isYoutubeMiniPlayerOpen}
          onClick={() => setIsYoutubeMiniPlayerOpen((open) => !open)}
          aria-label={youtubeTitle}
          title={youtubeTitle}
        >
          <Play />
        </Button>

        {hasMenuButtons && (
          <>
            <Button
              size="icon"
              variant="circular"
              aria-label={t`Enter fullscreen`}
              title={t`Enter fullscreen`}
              onClick={fullScreenHandle.enter}
            >
              <Fullscreen />
            </Button>
            <SessionView
              isOnline={isOnline}
              songDB={songDB}
              userData={userData}
              songId={songData.id}
              feedStatus={feedStatus}
            />
          </>
        )}

        {/* Random and settings are the last two on the song list too, so that they stay in place. */}
        {!feedStatus || !feedStatus.enabled || feedStatus.isMaster ? (
          <RandomSong
            songDB={songDB}
            currentSong={songData}
            userData={userData}
          />
        ) : (
          <Button
            size="icon"
            variant="circular"
            disabled
            className="!opacity-100"
          >
            {feedStatus?.isConnected ? (
              <AvatarWithFallback
                avatarSrc={feedStatus.sessionState?.masterAvatar ?? undefined}
                fallbackStr={feedStatus.sessionState?.masterNickname ?? "?"}
                avatarClassName="h-full w-full"
              />
            ) : (
              <CloudOff />
            )}
          </Button>
        )}

        <ToolbarSettings
          songs={songDB.songs}
          isSongOpen
          appSettingsInline={hasMenuButtons}
        >
          <CompactItem.Header>{t`Song actions`}</CompactItem.Header>
          <DropdownMenuSeparator />
          {!hasMenuButtons && (
            <>
              <ShareSongButton
                feedStatus={feedStatus}
                userData={userData}
                songId={songData.id}
                onEditNickname={() => setNicknameDialogOpen(true)}
              />

              <DropdownMenuItem
                onClick={fullScreenHandle.enter}
              >
                <CompactItem.Shell>
                  <CompactItem.Icon>
                    <Fullscreen />
                  </CompactItem.Icon>
                  <CompactItem.Body title={t`Enter fullscreen`} />
                </CompactItem.Shell>
              </DropdownMenuItem>
            </>
          )}

          <DropdownMenuItem
            className="lg:hidden"
            asChild={!!songData.youtubeId}
            disabled={!songData.youtubeId}
          >
            {songData.youtubeId ? (
              <a
                className="w-full"
                href={youtubeWatchUrl(songData.youtubeId)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <CompactItem.Shell className="cursor-pointer w-full">
                  <CompactItem.Icon>
                    <Play />
                  </CompactItem.Icon>
                  <CompactItem.Body title={t`Watch on YouTube`} />
                </CompactItem.Shell>
              </a>
            ) : (
              <CompactItem.Shell className="w-full">
                <CompactItem.Icon>
                  <Play />
                </CompactItem.Icon>
                <CompactItem.Body title={t`Watch on YouTube`} />
              </CompactItem.Shell>
            )}
          </DropdownMenuItem>

          {userData && (
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault();
                toggleFavorite();
              }}
            >
              <CompactItem.Shell>
                <CompactItem.Icon>
                  <Heart
                    className={isFavorite ? "fill-current" : ""}
                  />
                </CompactItem.Icon>
                <CompactItem.Body
                  title={isFavorite ? t`In your songbook` : t`Add to songbook`}
                  subtitle={
                    isFavorite
                      ? t`Your key & capo for this song are saved here`
                      : t`Adds song to your songbook and remembers the selected key & capo`
                  }
                />
              </CompactItem.Shell>
            </DropdownMenuItem>
          )}

          <DropdownMenuItem>
            <Link
              className="w-full"
              to="/edit/$songId"
              params={{ songId: songData.id }}
              search={{ version: songData.versionId }}
            >
              <CompactItem.Shell className="cursor-pointer w-full">
                <CompactItem.Icon>
                  <Pencil />
                </CompactItem.Icon>
                <CompactItem.Body title={t`View in Editor`} />
              </CompactItem.Shell>
            </Link>
          </DropdownMenuItem>
        </ToolbarSettings>
      </ToolbarBase>
      <SetNicknameDialog
        open={nicknameDialogOpen}
        onOpenChange={setNicknameDialogOpen}
      />
      {isYoutubeMiniPlayerOpen && songData.youtubeId && (
        <YoutubeMiniPlayer
          youtubeId={songData.youtubeId}
          onClose={() => setIsYoutubeMiniPlayerOpen(false)}
        />
      )}
    </div>
  );
};
