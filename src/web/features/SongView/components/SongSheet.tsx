import { memo } from "react";

/**
 * The rendered song (HTML from renderSong). Memoized because React writes the
 * inner HTML again on every render, even an unchanged one, which would discard
 * what columnLayout.ts has set on the elements inside (wrapped strumming).
 */
const SongSheet = memo(function SongSheet({ html }: { html: string }) {
  return <div id="song-content-wrapper" dangerouslySetInnerHTML={{ __html: html }} />;
});

export default SongSheet;
