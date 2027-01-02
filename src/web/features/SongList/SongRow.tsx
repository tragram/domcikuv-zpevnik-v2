import { formatArtists, formatSurnames } from "src/lib/artists";
import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { Check, VideoOff } from "lucide-react";
import { memo } from "react";
import { UserData } from "src/web/hooks/use-user-data";

import CircularProgress from "~/components/circular-progress";
import { FavoriteButton } from "~/components/FavoriteButton";
import { IllustrationPopup } from "~/components/IllustrationPopup";
import LanguageFlag from "~/components/LanguageFlag";
import { Avatar, AvatarImage } from "~/components/ui/avatar";
import { YoutubeButton } from "~/components/YoutubeButton";
import { monthName } from "~/lib/i18n";
import { cn } from "~/lib/utils";
import { SongData } from "src/lib/songData";

interface SongInfoProps {
  title: string;
  artist: string;
  className?: string;
}

const SongInfo = memo(({ title, artist, className = "" }: SongInfoProps) => {
  const surnames = formatSurnames(artist);
  return (
    <div className={cn("min-w-36 flex-col content-center text-left", className)}>
      <h2 className="song-title truncate text-sm font-bold">{title}</h2>
      <h3 className={cn("song-artist truncate text-sm text-muted-foreground", surnames && "@container")}>
        {surnames ? (
          <>
            <span className="@min-[21rem]:hidden">{surnames}</span>
            <span className="hidden @min-[21rem]:inline">{formatArtists(artist)}</span>
          </>
        ) : formatArtists(artist)}
      </h3>
    </div>
  );
});

interface DateDisplayProps {
  month?: number;
  year?: number;
  className?: string;
}

const DateDisplay = memo(({ month, year, className = "" }: DateDisplayProps) => {
  // Subscribes to the active language, so month names follow a switch.
  const { i18n } = useLingui();
  return (
    <div
      className={cn(
        "min-w-20 flex-col content-center justify-center text-center",
        className,
      )}
    >
      {month && year && (
        <>
          <h3 className="text-xs text-muted-foreground">
            {monthName(month, i18n.locale)}
          </h3>
          <h2 className="text-sm text-muted-foreground">{year}</h2>
        </>
      )}
    </div>
  );
});

interface VocalRangeIndicatorProps {
  songRangeSemitones: number | undefined;
  maxRange: number | undefined;
  className?: string;
}

interface TempoDisplayProps {
  tempo?: number;
  className?: string;
}

// BPM counts the beat you tap (dotted quarters in 6/8), so the number compares
// between meters without showing the time signature.
const TempoDisplay = memo(({ tempo, className = "" }: TempoDisplayProps) => (
  <div
    className={cn(
      "min-w-12 flex-col content-center justify-center text-center text-muted-foreground",
      className,
    )}
  >
    {tempo && (
      <>
        <div className="text-xs lowercase"><Trans>BPM</Trans></div>
        <div className="text-sm">{tempo}</div>
      </>
    )}
  </div>
));

const VocalRangeIndicator = memo(
  ({
    songRangeSemitones,
    maxRange,
    className = "",
  }: VocalRangeIndicatorProps) => {
    const innerHTML =
      songRangeSemitones && maxRange ? (
        <CircularProgress value={songRangeSemitones} maxValue={maxRange} />
      ) : (
        <></>
      );
    return (
      <div className={cn("min-w-12 content-center justify-center", className)}>
        <div className="flex items-center">{innerHTML}</div>
      </div>
    );
  },
);

interface SongRowProps {
  song: SongData;
  maxRange?: number | undefined;
  userData: UserData;
  externalSearch?: boolean;
  // Owner userId when this list is filtered to a single other user's songbook;
  // opens the song in that owner's key/capo/version context.
  songbookOwner?: string;
  // Link to exactly this version, for sheets the catalog can't resolve by song id.
  linkToVersion?: boolean;
  // Playlist-building mode: the avatar becomes a checkbox and clicking the row
  // toggles selection instead of navigating to the song.
  playlistMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (song: SongData) => void;
}
const SongRow = memo(
  ({
    song,
    maxRange,
    userData,
    externalSearch = false,
    songbookOwner,
    linkToVersion = false,
    playlistMode = false,
    isSelected = false,
    onToggleSelect,
  }: SongRowProps) => {
    const { t } = useLingui();
    if (!song) {
      console.error("Invalid song provided to SongRow", song);
      return (
        <div className="text-foreground container mx-auto flex h-[70px] max-w-3xl items-center bg-background px-2 sm:px-4">
          <Trans>Invalid song</Trans>
        </div>
      );
    }
    const externalSourceId = song.sourceAttribution?.sourceId;
    if (externalSearch && (!externalSourceId || !song.url())) {
      console.error("Invalid external song provided to SongRow", song);
      return null;
    }

    // In playlist mode only songs with a YouTube video can be selected.
    const hasVideo = !!song.youtubeId;

    // No backdrop-filter here: the row behind is already blurred, so blurring
    // it again looked identical but cost a second blur pass on every frame.
    const linkClassName =
      "song-row bg-panel hover:bg-background relative flex h-12 w-full rounded-full";

    const linkInnerContent = (
      <>
        <div className="relative flex min-w-[72px] content-center justify-center rounded-l-full" />

        <SongInfo
          title={song.title}
          artist={song.artist}
          className="flex-auto"
        />

        {song.youtubeId && !externalSearch && (
          <YoutubeButton
            youtubeId={song.youtubeId}
            className="hidden shrink-0 xsm:flex"
          />
        )}

        {userData && !externalSearch && (
          <FavoriteButton
            song={song}
            userId={userData.profile.id}
            className="hidden shrink-0 basis-1/12 xs:flex"
          />
        )}

        <TempoDisplay
          tempo={song.tempo}
          className="hidden shrink-0 basis-1/12 sm:flex"
        />

        <DateDisplay
          month={song.createdAt.getMonth() + 1}
          year={song.createdAt.getFullYear()}
          className="hidden shrink-0 basis-1/12 lg:flex"
        />

        <VocalRangeIndicator
          songRangeSemitones={song.range?.semitones}
          maxRange={maxRange}
          className="hidden shrink-0 basis-1/12 md:flex"
        />

        <div className="flex min-w-10 shrink-0 basis-[5%] items-center justify-end p-2">
          {!externalSearch && song.language && (
            <LanguageFlag language={song.language} />
          )}
        </div>
      </>
    );

    return (
      // 8px more on the left, where the picture sticks out of the row.
      <div className="song-row-wrapper container mx-auto flex h-[70px] max-w-3xl items-center pr-2 pl-4 sm:pr-4 sm:pl-6">
        <div className="relative flex h-14 w-full min-w-72 rounded-full hc:border-foreground hc:border-4">
          {/* The blurred thumbnail is its own layer with a plain `filter`,
              which the browser rasterizes once; a backdrop-filter would be
              re-blurred on every scroll frame (costly on tablets). */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-full hc:hidden"
          >
            <div
              className="song-row-bg-image absolute -inset-6 blur-xl dark:-inset-3 dark:blur-md"
              style={{ backgroundImage: `url("${song.thumbnailURL()}")` }}
            />
          </div>
          <div className="row-text-shadow relative flex h-full w-full items-center rounded-full shadow-black pr-1 hc:pr-0">
            {playlistMode ? (
              <div className="pointer-events-none absolute -left-2 top-0 bottom-0 m-auto z-10 h-16 w-16">
                <Avatar
                  className={cn(
                    "h-full w-full border-2 transition-colors",
                    !hasVideo
                      ? "border-border"
                      : isSelected
                        ? "border-primary"
                        : "border-overlay-foreground/50",
                  )}
                >
                  <AvatarImage
                    src={song.thumbnailURL()}
                    alt={t`Song illustration thumbnail`}
                  />
                </Avatar>
                {hasVideo ? (
                  <div
                    className={cn(
                      "absolute inset-0 flex items-center justify-center rounded-full bg-primary/80 transition-opacity",
                      isSelected ? "opacity-100" : "opacity-0",
                    )}
                  >
                    <Check className="h-8 w-8 text-primary-foreground" />
                  </div>
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70">
                    <VideoOff className="h-6 w-6 text-muted-foreground" />
                  </div>
                )}
              </div>
            ) : (
              <IllustrationPopup
                avatarClassName="absolute -left-2 top-0 bottom-0 m-auto song-avatar z-10 w-16 h-16 text-large"
                song={song}
              />
            )}

            {playlistMode ? (
              hasVideo ? (
                <div
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  onClick={() => onToggleSelect?.(song)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onToggleSelect?.(song);
                    }
                  }}
                  className={cn(
                    linkClassName,
                    "cursor-pointer",
                    isSelected && "ring-primary ring-2",
                  )}
                >
                  {linkInnerContent}
                </div>
              ) : (
                <div
                  aria-disabled
                  title={t`No YouTube video — can't add to the playlist`}
                  className={cn(
                    linkClassName,
                    "cursor-not-allowed opacity-40 hover:bg-panel dark:hover:bg-panel",
                  )}
                >
                  {linkInnerContent}
                </div>
              )
            ) : externalSearch ? (
              <Link
                to="/import"
                search={{
                  id: song.id,
                  title: song.title,
                  artist: song.artist,
                  url: song.url()!,
                  sourceId: externalSourceId!,
                }}
                preload={false}
                className={linkClassName}
              >
                {linkInnerContent}
              </Link>
            ) : (
              <Link
                to="/song/$songId"
                params={{ songId: song.id }}
                search={
                  linkToVersion
                    ? { version: song.versionId }
                    : songbookOwner ? { songbook: songbookOwner } : {}
                }
                preload="intent"
                className={linkClassName}
              >
                {linkInnerContent}
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  },
);

export default SongRow;
