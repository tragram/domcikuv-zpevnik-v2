import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { songContentFields } from "src/lib/song-content";

// Localized counterpart of src/lib/song-content's English `songContentLabels`
// (src/lib is shared with the worker and can't use Lingui).
export const songContentLabelMessages: Record<(typeof songContentFields)[number], MessageDescriptor> = {
  title: msg`Title`,
  artist: msg`Artist`,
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
