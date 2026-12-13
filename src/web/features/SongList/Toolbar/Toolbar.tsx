import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { memo, useState } from "react";
import {
  ImagesIcon,
  ListVideo,
  Pencil,
  RefreshCw,
  Shield,
  User,
} from "lucide-react";
import { useMediaQuery } from "usehooks-ts";
import RandomSong from "~/components/RandomSong";
import { UserData } from "~/hooks/use-user-data";
import { cn } from "~/lib/utils";
import { CompactItem } from "~/components/RichDropdown";
import { LanguageToggle } from "~/components/LanguageToggle";
import { ThemeToggle } from "~/components/ThemeToggle";
import ToolbarBase from "~/components/ToolbarBase";
import { ToolbarSettings } from "~/components/ToolbarSettings";
import { Button } from "~/components/ui/button";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "~/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { useIsOnline } from "~/hooks/use-is-online";
import type { SongDB } from "~/types/types";
import Filtering from "./filters/Filters";
import SearchBar from "./SearchBar";
import SessionView from "./SessionView";
import SortMenu from "./SortMenu";
import { Separator } from "src/web/components/ui/separator";

interface CompactMenuItemsProps {
  isOnline: boolean;
  profileAvailable: boolean;
  isAdmin: boolean;
  playlistMode: boolean;
  onTogglePlaylistMode: () => void;
  onRefresh: () => void;
}

const CompactMenuItems = ({
  isOnline,
  profileAvailable,
  isAdmin,
  playlistMode,
  onTogglePlaylistMode,
  onRefresh,
}: CompactMenuItemsProps) => {
  const { t } = useLingui();
  return (
    <>
      <CompactItem.Header><Trans>Menu</Trans></CompactItem.Header>
      <DropdownMenuSeparator />

      <DropdownMenuItem
        onClick={onRefresh}
        disabled={!isOnline}
        className="w-full cursor-pointer"
      >
        <CompactItem.Shell>
          <CompactItem.Icon>
            <RefreshCw />
          </CompactItem.Icon>
          <CompactItem.Body title={t`Refresh songs`} />
        </CompactItem.Shell>
      </DropdownMenuItem>

      <DropdownMenuItem
        onClick={onTogglePlaylistMode}
        className="w-full cursor-pointer"
      >
        <CompactItem.Shell>
          <CompactItem.Icon>
            <ListVideo />
          </CompactItem.Icon>
          <CompactItem.Body
            title={playlistMode ? t`Exit playlist` : t`YouTube playlist`}
          />
        </CompactItem.Shell>
      </DropdownMenuItem>

      <DropdownMenuItem asChild>
        <Link to="/edit" className="w-full cursor-pointer">
          <CompactItem.Shell>
            <CompactItem.Icon>
              <Pencil />
            </CompactItem.Icon>
            <CompactItem.Body title={t`Add song`} />
          </CompactItem.Shell>
        </Link>
      </DropdownMenuItem>

      <DropdownMenuItem asChild disabled={!profileAvailable}>
        <Link to="/profile" className="w-full cursor-pointer">
          <CompactItem.Shell>
            <CompactItem.Icon>
              <User />
            </CompactItem.Icon>
            <CompactItem.Body title={t`Profile`} />
          </CompactItem.Shell>
        </Link>
      </DropdownMenuItem>

      {isAdmin && (
        <DropdownMenuItem asChild disabled={!isOnline}>
          <Link to="/admin" className="w-full cursor-pointer">
            <CompactItem.Shell>
              <CompactItem.Icon>
                <Shield />
              </CompactItem.Icon>
              <CompactItem.Body title={t`Admin`} />
            </CompactItem.Shell>
          </Link>
        </DropdownMenuItem>
      )}

      <DropdownMenuItem asChild>
        <Link to="/gallery" className="w-full cursor-pointer">
          <CompactItem.Shell>
            <CompactItem.Icon>
              <ImagesIcon />
            </CompactItem.Icon>
            <CompactItem.Body title={t`Gallery`} />
          </CompactItem.Shell>
        </Link>
      </DropdownMenuItem>
    </>
  );
};

interface ToolbarProps {
  songDB: SongDB;
  isVisible: boolean;
  isAdmin: boolean;
  userData: UserData;
  playlistMode: boolean;
  onTogglePlaylistMode: () => void;
  onRefresh: () => void;
  isSyncing: boolean;
}

function Toolbar({
  songDB,
  isVisible,
  isAdmin,
  userData,
  playlistMode,
  onTogglePlaylistMode,
  onRefresh,
  isSyncing,
}: ToolbarProps) {
  const { t } = useLingui();
  const isOnline = useIsOnline();
  const isWideToolbar = useMediaQuery("(min-width: 1400px)");
  // Logged-in users can open their (read-only) profile offline; logged-out users
  // only reach the login screen there, which needs the network — so offline +
  // logged-out leaves nothing to show.
  const profileAvailable = isOnline || !!userData;

  // The incremental sync often finishes faster than the eye can register, so a
  // purely isSyncing-driven spin reads as "nothing happened". Spin on click and
  // stop only at a full-rotation boundary once the sync is over.
  const [clickSpinning, setClickSpinning] = useState(false);
  const handleRefresh = () => {
    setClickSpinning(true);
    onRefresh();
  };

  return (
    <ToolbarBase
      isVisible={isVisible}
      childContainerClassName="max-sm:justify-between"
    >
      <TooltipProvider delayDuration={300}>
        <SortMenu />
        <Separator orientation="vertical" className="hidden min-[1400px]:flex h-6" />
        <SearchBar />
        <Separator orientation="vertical" className="hidden min-[1400px]:flex h-6" />
        <Filtering songDB={songDB} userData={userData} />

        <Separator
          orientation="vertical"
          className="hidden min-[1400px]:flex h-6"
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              className="hidden min-[1400px]:flex"
              size="icon"
              variant="circular"
              onClick={handleRefresh}
              disabled={!isOnline}
              aria-label={t`Refresh songs`}
            >
              <RefreshCw
                className={cn((clickSpinning || isSyncing) && "animate-spin")}
                onAnimationIteration={() => {
                  if (!isSyncing) setClickSpinning(false);
                }}
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p>
              {isOnline ? t`Refresh songs` : t`Offline — reconnect to refresh`}
            </p>
          </TooltipContent>
        </Tooltip>

        <div className="hidden min-[1400px]:flex h-full w-fit">
          <LanguageToggle />
        </div>
        <div className="hidden min-[1400px]:flex h-full w-fit">
          <ThemeToggle />
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              className={cn(
                "hidden min-[1400px]:flex",
                playlistMode && "ring-2 ring-primary text-primary",
              )}
              size="icon"
              variant="circular"
              onClick={onTogglePlaylistMode}
              aria-pressed={playlistMode}
            >
              <ListVideo />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p>{playlistMode ? t`Exit playlist` : t`Make YouTube playlist`}</p>
          </TooltipContent>
        </Tooltip>

        <Separator
          orientation="vertical"
          className="hidden min-[1400px]:flex h-6"
        />
        {profileAvailable && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                asChild
                className="hidden min-[1400px]:flex"
                size="icon"
                variant="circular"
              >
                <Link to="/edit">
                  <Pencil />
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p><Trans>Add song</Trans></p>
            </TooltipContent>
          </Tooltip>
        )}

        <Tooltip>
          <TooltipTrigger asChild>
            {profileAvailable ? (
              <Button
                asChild
                className="hidden min-[1400px]:flex"
                size="icon"
                variant="circular"
              >
                <Link to="/profile">
                  <User />
                </Link>
              </Button>
            ) : (
              <Button
                className="hidden min-[1400px]:flex"
                size="icon"
                variant="circular"
                disabled
              >
                <User />
              </Button>
            )}
          </TooltipTrigger>
          <TooltipContent>
            <p>
              {profileAvailable
                ? t`Profile`
                : t`Offline — log in when reconnected`}
            </p>
          </TooltipContent>
        </Tooltip>

        {isAdmin && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                asChild
                className="hidden min-[1400px]:flex"
                size="icon"
                variant="circular"
              >
                <Link to="/admin">
                  <Shield />
                </Link>
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p><Trans>Admin</Trans></p>
            </TooltipContent>
          </Tooltip>
        )}
        <Separator
          orientation="vertical"
          className="hidden min-[1400px]:flex h-6"
        />

        <SessionView isOnline={isOnline} songDB={songDB} userData={userData} />

        <RandomSong
          songs={songDB.songs}
          userData={userData}
          languageCounts={songDB.languages}
          availableSongbooks={songDB.songbooks}
        />

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              asChild
              className="hidden min-[1400px]:flex"
              size="icon"
              variant="circular"
            >
              <Link to="/gallery">
                <ImagesIcon />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p><Trans>Gallery</Trans></p>
          </TooltipContent>
        </Tooltip>

        <ToolbarSettings
          songs={songDB.songs}
          compactMenuItems={
            !isWideToolbar && (
              <CompactMenuItems
                isOnline={isOnline}
                profileAvailable={profileAvailable}
                isAdmin={isAdmin}
                playlistMode={playlistMode}
                onTogglePlaylistMode={onTogglePlaylistMode}
                onRefresh={onRefresh}
              />
            )
          }
        />
      </TooltipProvider>
    </ToolbarBase>
  );
}

// Memoized: SongList re-renders on every scroll frame (the virtualizer), and
// none of the toolbar's props change while scrolling.
export default memo(Toolbar);
