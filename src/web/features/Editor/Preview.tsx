import React from "react";
import { useLingui } from "@lingui/react/macro";
import { cn } from "~/lib/utils";
import { SongData } from "src/lib/songData";
import { EditorState } from "~/types/types";
import SongHeading from "../SongView/components/SongHeading";
import { useViewSettingsStore } from "../SongView/hooks/viewSettingsStore";
import { chordSettingsClassNames } from "../SongView/settings/ChordSettingsMenu";
import { layoutSettingsClassNames } from "../SongView/settings/LayoutSettings";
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

  return (
    <div className="relative h-full">
      <div
        className={cn(
          "main-container editor-preview-container",
          chordSettingsClassNames(chords),
          layoutSettingsClassNames(layout),
          editorState.chordpro.length === 0 ? "editor-content-empty" : "",
        )}
      >
        <SongHeading songData={songData} layoutSettings={layout} />
        <div
          id="song-content-wrapper"
          dangerouslySetInnerHTML={{ __html: renderedContent }}
        />
      </div>
    </div>
  );
};

export default Preview;
