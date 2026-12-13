import { useEffect, useRef } from "react";
import { FullScreen, useFullScreenHandle } from "react-full-screen";

import { cn } from "~/lib/utils";
import { SongData } from "src/lib/songData";
import { UserData } from "src/web/hooks/use-user-data";
import { FeedStatusBar } from "./components/FeedStatusBar";
import ScrollButtons from "./components/ScrollButtons";
import { SongContent } from "./components/SongContent";
import { SongViewLayout } from "./components/SongViewLayout";
import { FeedStatus } from "./hooks/useSessionSync";
import { SongbookOverride } from "./hooks/songTransposeMath";
import { useSongTranspose } from "./hooks/useSongTranspose";
import { useSourceTheme } from "./hooks/useSourceTheme";
import { useViewSettingsStore } from "./hooks/viewSettingsStore";
import { Toolbar } from "./settings/Toolbar";
import type { VersionSelection } from "./utils/versionDetails";
import "./SongView.css";

type DataForSongView = {
  songData: SongData;
  userData: UserData;
  feedStatus?: FeedStatus;
  versionSelection?: VersionSelection;
  // Present only when browsing another user's songbook (read-only): their saved
  // key/capo. Its presence puts the view in read-only mode.
  songbook?: {
    override: SongbookOverride;
  };
  // Master-broadcast wiring (song route only). The resolved transpose is pushed
  // to followers; absent on the feed/follower route, so the effect stays inert.
  broadcast?: {
    shouldShare: boolean;
    updateSong: (
      songId: string,
      transposeSteps: number,
      versionId: string,
      options: { versionRevision: number },
    ) => void;
  };
};

/**
 * Renders a song with its key/capo. A single transpose hook handles both modes
 * (the viewer's own song vs a read-only foreign songbook), selected by
 * `songbook`.
 */
export const SongView = ({
  songData,
  userData,
  feedStatus,
  versionSelection,
  songbook,
  broadcast,
}: DataForSongView) => {
  const transpose = useSongTranspose(
    songData,
    userData,
    feedStatus,
    songbook?.override,
  );
  const fullScreenHandle = useFullScreenHandle();
  const gestureContainerRef = useRef<HTMLDivElement>(null);
  const { layout: layoutSettings } = useViewSettingsStore();
  // External songs borrow their source's color scheme while open.
  useSourceTheme(songData.sourceThemeColor);

  // Master broadcast: push the *displayed* transpose to followers, read from the
  // hook's resolved value (not the raw store), so a saved key broadcasts even
  // with an untouched local store. Inert when not sharing / on the feed route.
  useEffect(() => {
    if (broadcast?.shouldShare && songData.versionId && songData.versionRevision != null) {
      broadcast.updateSong(
        songData.id,
        transpose.transposeSteps,
        songData.versionId,
        { versionRevision: songData.versionRevision },
      );
    }
    // Deps are intentionally fine-grained on the specific broadcast fields used
    // rather than the whole `broadcast` object, whose identity changes per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    broadcast?.shouldShare,
    broadcast?.updateSong,
    songData.id,
    songData.versionId,
    songData.versionRevision,
    transpose.transposeSteps,
  ]);

  // Prevent default pinch-zoom gesture behavior.
  useEffect(() => {
    const preventDefault = (e: Event) => e.preventDefault();
    document.addEventListener("gesturestart", preventDefault);
    document.addEventListener("gesturechange", preventDefault);
    return () => {
      document.removeEventListener("gesturestart", preventDefault);
      document.removeEventListener("gesturechange", preventDefault);
    };
  }, []);

  return (
    <SongViewLayout ref={gestureContainerRef}>
      <Toolbar
        songData={songData}
        userData={userData}
        transpose={transpose}
        fullScreenHandle={fullScreenHandle}
        feedStatus={feedStatus}
      />
      <FullScreen
        handle={fullScreenHandle}
        className={cn(
          "fullscreen-wrapper w-full overflow-x-clip",
          layoutSettings.fitScreenMode == "fitXY"
            ? " h-full "
            : "h-fit overflow-y-auto",
          feedStatus?.enabled ? "pb-8" : "",
        )}
      >
        <ScrollButtons fitScreenMode={layoutSettings.fitScreenMode} />
        <SongContent
          songData={songData}
          gestureContainerRef={gestureContainerRef}
          userData={userData}
          transpose={transpose}
          feedStatus={feedStatus}
          versionSelection={versionSelection}
        />
        <FeedStatusBar feedStatus={feedStatus} />
      </FullScreen>
    </SongViewLayout>
  );
};

export default SongView;
