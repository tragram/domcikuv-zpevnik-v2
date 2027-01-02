import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";

import { Clapperboard, Languages } from "lucide-react";
import { FavoriteButton } from "~/components/FavoriteButton";
import { parseTags } from "src/lib/song-tags";
import { SongData } from "src/lib/songData";
import { splitList } from "src/lib/text-list";
import { songTagLabels } from "~/lib/song-tag-labels";
import { cn } from "~/lib/utils";
import { SONG_SOURCES_PRETTY } from "src/lib/contracts/song-sources";
import { Link } from "@tanstack/react-router";
import type { UserData } from "~/hooks/use-user-data";
import { songsQueryOptions } from "~/hooks/use-songDB";
import { to_ascii } from "src/lib/song-ids";
import { SongVersionBadge } from "./SongVersionBadge";
import type { VersionSelection } from "../utils/versionDetails";
import type { FeedStatus } from "../hooks/useSessionSync";
import type { SongTranspose } from "../hooks/songTransposeMath";
import CapoControl from "../settings/CapoSettings";
import TempoMeta from "./TempoMeta";

// The text is small, so the area to tap reaches below it.
const smallLink = cn("relative underline-offset-2 hover:underline before:absolute before:-inset-x-1 before:top-0 before:-bottom-3");

const chip = cn("flex min-w-0 items-center gap-x-[0.4em] rounded-full bg-foreground/10 px-[0.7em]");

/** One of the details under the title, with a dot before it. At the start of a
    line the dot is outside of the heading, which cuts it off. */
const Detail = ({ children }: { children: React.ReactNode }) => (
  <li
    className="relative flex min-w-0 items-center gap-x-[0.4em] pl-[1.6em] empty:hidden before:absolute before:left-0 before:w-[1.6em] before:text-center before:content-['·']"
  >
    {children}
  </li>
);

interface SongHeadingProps {
  songData: SongData;
  // The viewer's resolved key/capo. Omitted in read-only contexts (the editor
  // preview): the heading then falls back to the song's own key/capo and the
  // capo stepper is inert.
  transpose?: SongTranspose;
  versionSelection?: VersionSelection;
  userData?: UserData;
  feedStatus?: FeedStatus;
}

function formatChords(data: string) {
  return data.split(/(\d|[#b])/).map((part, index) => {
    if (/\d/.test(part)) return <sub key={index}>{part}</sub>;
    if (/[#b]/.test(part)) return <sup key={index}>{part}</sup>;
    return part;
  });
}
const SongHeading: React.FC<SongHeadingProps> = ({
  songData,
  transpose,
  versionSelection,
  userData,
  feedStatus,
}) => {
  const { t } = useLingui();
  const tags = parseTags(songData.tags);
  // The link to the film is there to find its other songs. Only reads the
  // catalog, without fetching it; until it is there, the film is shown.
  const { data: onlySongFromFilm = false } = useQuery({
    ...songsQueryOptions(), enabled: false,
    select: (songs) => !songs.some((song) =>
      song.id !== songData.id && to_ascii(song.featuredIn ?? "") === to_ascii(songData.featuredIn ?? "")),
  });
  const origins = [
    { Icon: Clapperboard, label: t`Film or show`, name: transpose && onlySongFromFilm ? undefined : songData.featuredIn },
    { Icon: Languages, label: t`Original song`, name: songData.originalSong },
  ].filter((origin) => origin.name);
  // Not in the editor preview, where it would leave the editor.
  const searchLink = (text: string, className = "hover:underline") => transpose
    ? <Link to="/" search={{ search: text }} className={className}>{text}</Link>
    : text;
  // Read-only contexts (editor preview) pass no transpose: fall back to the
  // song's own key/capo and leave the capo stepper inert.
  const transposeSteps = transpose?.transposeSteps ?? 0;
  const capo = transpose?.capo ?? songData.capo ?? 0;
  const originalCapo = transpose?.originalCapo ?? songData.capo ?? 0;
  const setCapo = transpose?.setCapo;
  const songbookPersonalization = transpose?.songbookPersonalization;
  // Also without a login: like the key, the capo is then kept on this device.
  // Shown even at 0, otherwise there would be nothing to click to set one.
  const canEditCapo = !!setCapo;
  const showCapo = canEditCapo || capo > 0;
  const showRange = !songData.sourceAttribution && !!songData.range;
  const sourceName = songData.sourceAttribution && SONG_SOURCES_PRETTY[songData.sourceAttribution.sourceId];
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-4 mb-[1em] text-primary dark:text-foreground">
      <div className="song-heading leading-tight">
        {/* The artists and details wrap, rather than making the heading wider than
            the lyrics: that would shrink the song or move it off the center. */}
        <h2 className="w-0 min-w-full overflow-x-clip font-semibold uppercase select-text">
          {/* Every name has a dot before it. At the start of a line the dot is
              outside of the heading, which cuts it off. */}
          <span className="-ml-[0.8em] flex flex-wrap">
            {splitList(songData.artist).map((name) => (
              <span
                key={name}
                className="relative pl-[0.8em] before:absolute before:left-0 before:w-[0.8em] before:text-center before:content-['·']"
              >
                {searchLink(name)}
              </span>
            ))}
          </span>
        </h2>
        <h2 className="text-[1.125em] font-bold text-wrap select-text">
          {songData.title}
        </h2>
      </div>
      {/* Next to both the title and the details, so that it makes the heading no taller. */}
      <div className="col-start-2 row-span-2 row-start-1 flex flex-col items-center justify-center gap-y-[0.2em]">
        <div className="max-w-[12em] text-[0.6em] leading-[1.8] text-muted-foreground empty:hidden">
          <SongVersionBadge
            key={`${songData.id}:${songData.versionId}`}
            songData={songData}
            userData={userData}
            selection={versionSelection}
            feedStatus={feedStatus}
          />
        </div>
        {userData && (
          <FavoriteButton
            song={songData}
            userId={userData.profile.id}
            showSavedVersionPrompt
            canSaveDisplayedVersion={versionSelection?.source !== "songbook" && (!feedStatus?.enabled || feedStatus.isMaster)}
            personalization={songbookPersonalization}
            iconClassName="size-[2em] stroke-[1.5] max-w-14"
            className="p-0"
          />
        )}
      </div>
      <div className="col-start-1 w-0 min-w-full overflow-x-clip text-[0.6em] leading-[1.8] text-muted-foreground">
        <ul className="-ml-[1.6em] mt-[0.3em] flex flex-wrap gap-y-[0.2em]">
          {showRange && (
            <Detail>
              <h3 className="whitespace-nowrap sub-sup-container">
                {formatChords(songData.range!.toString(transposeSteps, true))}
              </h3>
            </Detail>
          )}
          {showCapo && (
            <Detail>
              <CapoControl
                capo={capo}
                setCapo={setCapo ?? (() => {})}
                originalCapo={originalCapo}
                editable={canEditCapo}
              />
            </Detail>
          )}
          <Detail>
            <TempoMeta tempo={songData.tempo} timeSignature={songData.timeSignature} />
          </Detail>
          {songData.sourceAttribution && (
            <Detail>
              <Link to={songData.sourceAttribution.url} target="_blank" className={smallLink}>
                <Trans>Imported from {sourceName}</Trans>
              </Link>
            </Detail>
          )}
          {(tags.length > 0 || origins.length > 0) && (
            <li className="min-w-0 pl-[1.6em]">
              <ul aria-label={t`Tags`} className="flex flex-wrap gap-[0.4em]">
                {tags.map((tag) => (
                  <li key={tag} className={chip}>{searchLink(t(songTagLabels[tag]), smallLink)}</li>
                ))}
                {origins.map(({ Icon, label, name }) => (
                  <li key={label} title={label} className={chip}>
                    <Icon aria-hidden className="size-[1.2em] shrink-0" />
                    <span className="sr-only">{label}: </span>
                    {searchLink(name!, smallLink)}
                  </li>
                ))}
              </ul>
            </li>
          )}
        </ul>
      </div>
    </div>
  );
};

export default SongHeading;
