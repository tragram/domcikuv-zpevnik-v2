// Shared client/server contract: shape of an external-search result. The
// worker's scrapers produce it; the import page validates router state with it.
import { z } from "zod/mini";
import { SONG_SOURCES, SONG_SOURCE_ORIGINS } from "./song-sources";

export const externalSearchResultSchema = z.object({
  id: z.string(),
  title: z.string(),
  artist: z.string(),
  url: z.string(),
  sourceId: z.enum(SONG_SOURCES),
}).check(
  // The server fetches this address, so it must belong to the named source.
  z.refine(
    ({ url, sourceId }) =>
      URL.canParse(url) && new URL(url).origin === SONG_SOURCE_ORIGINS[sourceId],
    { path: ["url"], message: "Address does not belong to the song source" },
  ),
);

export type ExternalSearchResult = z.infer<typeof externalSearchResultSchema>;
