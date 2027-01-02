import type { SongVersionDB } from "../../src/lib/db/schema";
import { formatChordpro } from "../../src/lib/formatChordpro";
import { SongData } from "../../src/lib/songData";

type SnapshotSheet = Pick<SongVersionDB,
  "songId" | "title" | "artist" | "tags" | "featuredIn" | "originalSong" | "key" | "createdAt" | "updatedAt" | "startMelody" |
  "language" | "tempo" | "timeSignature" | "capo" | "range" | "chordpro"
>;

export function renderSnapshotSheet(
  version: SnapshotSheet,
  illustration?: ConstructorParameters<typeof SongData>[0]["currentIllustration"],
) {
  const sheet = new SongData({
    id: version.songId,
    title: version.title || "Unknown",
    artist: version.artist || "Unknown",
    tags: version.tags || undefined,
    featuredIn: version.featuredIn || undefined,
    originalSong: version.originalSong || undefined,
    key: version.key || undefined,
    createdAt: version.createdAt,
    updatedAt: version.updatedAt,
    startMelody: version.startMelody || undefined,
    language: version.language || "other",
    tempo: version.tempo ? Number(version.tempo) : undefined,
    timeSignature: version.timeSignature || undefined,
    capo: version.capo || 0,
    range: version.range || undefined,
    chordpro: version.chordpro,
    externalSource: null,
    currentIllustration: illustration,
    isFavoriteByCurrentUser: false,
  });
  return formatChordpro(sheet.toChordpro());
}
