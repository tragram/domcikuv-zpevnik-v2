import { Trans } from "@lingui/react/macro";
import { Button } from "~/components/ui/button";
import { Download } from "lucide-react";
import { SongData } from "src/lib/songData";
import { EditorState } from "~/types/types";

type DownloadButtonProps = {
  editorState: EditorState;
};

const DownloadButton: React.FC<DownloadButtonProps> = ({ editorState }) => {
  // Function to handle the download
  const handleDownload = () => {
    const songData = SongData.fromEditor(editorState);
    // Create a blob and download it
    const blob = new Blob([songData.toChordpro()], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const filename =
      editorState.title && editorState.artist
        ? SongData.baseId(editorState.title, editorState.artist) + ".pro"
        : "artist-title.pro";
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();

    // Cleanup
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 0);
  };

  return (
    <Button onClick={handleDownload} variant="toolbar">
      <Trans>Download ChordPro</Trans>
      <Download />
    </Button>
  );
};

export default DownloadButton;
