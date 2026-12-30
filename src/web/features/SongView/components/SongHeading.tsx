import { Trans } from "@lingui/react/macro";
import { useLayoutEffect, useRef } from "react";

import { FavoriteButton } from "~/components/FavoriteButton";
import { SongData } from "src/lib/songData";
import type { LayoutSettings } from "../hooks/viewSettingsStore";
import { SONG_SOURCES_PRETTY } from "src/lib/contracts/song-sources";
import { Link } from "@tanstack/react-router";
import type { UserData } from "~/hooks/use-user-data";
import { SongVersionBadge } from "./SongVersionBadge";
import type { VersionSelection } from "../utils/versionDetails";
import type { FeedStatus } from "../hooks/useSessionSync";
import type { SongTranspose } from "../hooks/songTransposeMath";
import CapoControl from "../settings/CapoSettings";
import TempoMeta from "./TempoMeta";

interface SongHeadingProps {
  songData: SongData;
  layoutSettings: LayoutSettings;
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
  layoutSettings,
  transpose,
  versionSelection,
  userData,
  feedStatus,
}) => {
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
  const containerRef = useRef<HTMLDivElement>(null);

  // When title and metadata don't fit side by side, `data-wrapped` turns the
  // heading into a grid: title and heart, then the metadata in one line below.
  // It is set directly on the element, since measuring needs it off for a moment:
  // the question is always whether the side-by-side layout would fit.
  useLayoutEffect(() => {
    const heading = containerRef.current;
    if (!heading) return;

    const observer = new ResizeObserver(() => {
      requestAnimationFrame(() => {
        const [title, details] = Array.from(heading.children) as HTMLElement[];
        heading.removeAttribute("data-wrapped");
        const wrapped = details.offsetTop > title.offsetTop;
        heading.toggleAttribute("data-wrapped", wrapped);
      });
    });

    observer.observe(heading);
    return () => observer.disconnect();
  }, [layoutSettings, songData]); // Re-run only if settings/data change
  return (
    <div
      ref={containerRef}
      className="group/heading flex w-full justify-between flex-wrap gap-4 data-[wrapped]:grid data-[wrapped]:grid-cols-[1fr_auto] data-[wrapped]:gap-y-0 text-primary dark:text-foreground rounded-2xl dark:rounded-none mb-4 data-[wrapped]:mb-[1em]"
    >
      <div className="flex flex-col flex-grow align-middle justify-start song-heading group-data-[wrapped]/heading:leading-tight">
        <h2 className="font-semibold text-wrap uppercase select-text">
          {/* Not in the editor preview, where it would leave the editor. */}
          {transpose ? (
            <Link to="/" search={{ search: songData.artist }} className="hover:underline">
              {songData.artist}
            </Link>
          ) : songData.artist}
        </h2>
        <h2 className="text-[1.125em] font-bold text-wrap select-text">
          {songData.title}
        </h2>
      </div>
      <div className="flex flex-col items-end justify-between gap-y-[0.15em] self-stretch group-data-[wrapped]/heading:contents">
        <SongVersionBadge
          key={`${songData.id}:${songData.versionId}`}
          songData={songData}
          userData={userData}
          selection={versionSelection}
          feedStatus={feedStatus}
        />
        <div className="flex items-center gap-4 md:gap-6 group-data-[wrapped]/heading:contents">
          <div className="flex shrink-0 flex-col justify-between items-end gap-y-[0.15em] text-right text-muted-foreground group-data-[wrapped]/heading:col-span-full group-data-[wrapped]/heading:flex-row group-data-[wrapped]/heading:flex-wrap group-data-[wrapped]/heading:items-center group-data-[wrapped]/heading:justify-start group-data-[wrapped]/heading:gap-x-[0.6em] group-data-[wrapped]/heading:text-left">
            {/* Capo and range share a line, like tempo and time signature. */}
            {(showCapo || showRange) && (
              <div className="flex items-center gap-[0.4em] text-[0.6em] leading-[1.8] text-nowrap">
                {showCapo && (
                  <CapoControl
                    capo={capo}
                    setCapo={setCapo ?? (() => {})}
                    originalCapo={originalCapo}
                    editable={canEditCapo}
                    className="leading-tight text-muted-foreground"
                  />
                )}
                {showCapo && showRange && <span aria-hidden>·</span>}
                {showRange && (
                  <h3 className="whitespace-nowrap sub-sup-container">
                    {formatChords(songData.range!.toString(transposeSteps, true))}
                  </h3>
                )}
              </div>
            )}
            <TempoMeta
              tempo={songData.tempo}
              timeSignature={songData.timeSignature}
              className="text-[0.6em] leading-tight text-muted-foreground"
            />
            {songData.sourceAttribution && (
              <Link
                className="text-[0.55em] leading-tight text-muted-foreground"
                to={songData.sourceAttribution.url}
                target="_blank"
              >
                <Trans>Imported from {sourceName}</Trans>
              </Link>
            )}

          </div>
          {userData && (
            <FavoriteButton
              song={songData}
              userId={userData.profile.id}
              showSavedVersionPrompt
              canSaveDisplayedVersion={versionSelection?.source !== "songbook" && (!feedStatus?.enabled || feedStatus.isMaster)}
              personalization={songbookPersonalization}
              iconClassName="size-[2em] stroke-[1.5] max-w-14"
              className="self-center p-0 group-data-[wrapped]/heading:col-start-2 group-data-[wrapped]/heading:row-start-1"
            />
          )}

        </div>

      </div>
    </div>
  );
};

export default SongHeading;
