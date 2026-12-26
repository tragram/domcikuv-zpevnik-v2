import React, { useLayoutEffect, useRef } from "react";
import { useLingui } from "@lingui/react/macro";
import { cn } from "~/lib/utils";
import { SongData } from "src/lib/songData";
import { EditorState } from "~/types/types";
import SongHeading from "../SongView/components/SongHeading";
import SongSheet from "../SongView/components/SongSheet";
import { useViewSettingsStore } from "../SongView/hooks/viewSettingsStore";
import { chordSettingsClassNames } from "../SongView/settings/ChordSettingsMenu";
import { layoutSettingsClassNames } from "../SongView/settings/LayoutSettings";
import { wrapOverflowingStrumming } from "../SongView/utils/columnLayout";
import { guessKey } from "../SongView/utils/guessKey";
import { renderSong } from "../SongView/utils/songRendering";

interface PreviewProps {
  editorState: EditorState;
}

const Preview: React.FC<PreviewProps> = ({ editorState }) => {
  const { t } = useLingui();
  const { layout, chords } = useViewSettingsStore();
  const songData = SongData.fromEditor(editorState);
  let renderedContent = "";
  try {
    renderedContent = renderSong(
      songData,
      0, // transposeSteps
      chords.czechChordNames,
      guessKey(editorState.chordpro),
      { showEditorWarnings: true },
    );
  } catch (error) {
    console.error("Error rendering song:", error);
    renderedContent = `<p>${t`Error rendering song content.`}</p>`;
  }

  // The preview is not fitted to its panel like the song view, only wrapped.
  const contentRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const wrap = () => wrapOverflowingStrumming(content);
    const observer = new ResizeObserver(wrap);
    observer.observe(content);
    document.fonts?.addEventListener("loadingdone", wrap);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", wrap);
    };
  }, [renderedContent, layout, chords]);

  return (
    <div className="relative h-full">
      <div
        ref={contentRef}
        className={cn(
          "main-container editor-preview-container",
          chordSettingsClassNames(chords),
          layoutSettingsClassNames(layout),
          editorState.chordpro.length === 0 ? "editor-content-empty" : "",
        )}
      >
        <SongHeading songData={songData} layoutSettings={layout} />
        <SongSheet html={renderedContent} />
      </div>
    </div>
  );
};

export default Preview;
