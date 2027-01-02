import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { formatArtists } from "src/lib/artists";
import type { songContentFields } from "src/lib/song-content";
import { parseTags } from "src/lib/song-tags";
import { i18n } from "./i18n";
import { songTagLabels } from "./song-tag-labels";

// Localized counterpart of src/lib/song-content's English `songContentLabels`
// (src/lib is shared with the worker and can't use Lingui).
export const songContentLabelMessages: Record<(typeof songContentFields)[number], MessageDescriptor> = {
  title: msg`Title`,
  artist: msg`Artist`,
  tags: msg`Tags`,
  featuredIn: msg`Film or show`,
  originalSong: msg`Original song`,
  chordpro: msg`Sheet`,
  key: msg`Key`,
  language: msg`Language`,
  capo: msg`Capo`,
  range: msg`Vocal range`,
  startMelody: msg`Start melody`,
  tempo: msg`Tempo`,
  timeSignature: msg`Time signature`,
  youtubeId: msg`YouTube video`,
  label: msg`Version name`,
  description: msg`Description`,
};

/** A saved value as people read it, or undefined when it is empty. */
export function formatSongContent(key: (typeof songContentFields)[number], value: string | number | null | undefined) {
  if (value == null) return undefined;
  if (key === "artist") return formatArtists(String(value));
  if (key === "tags") return parseTags(String(value)).map((tag) => i18n._(songTagLabels[tag])).join(", ");
  return String(value);
}
