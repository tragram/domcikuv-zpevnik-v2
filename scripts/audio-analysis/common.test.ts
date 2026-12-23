import { describe, expect, it } from "vitest";
import { Key } from "../../src/lib/musicTypes";
import {
  buildSuggestion,
  describeKeyMatch,
  isTicked,
  parseCsv,
  toCsv,
  type ExportedSong,
} from "./common";

const song = (overrides: Partial<ExportedSong> = {}): ExportedSong => ({
  songId: "song",
  versionId: "v1",
  title: "Píseň, \"první\"",
  artist: "Žluťoučký kůň",
  youtubeId: "abcdefghijk",
  key: null,
  capo: null,
  tempo: null,
  timeSignature: null,
  chordKey: "G",
  ...overrides,
});

const confident = {
  youtubeId: "abcdefghijk",
  bpm: 96.4,
  bpmConfidence: 0.9,
  beatsPerBar: 3,
  meterConfidence: 0.95,
  keyPitchClass: 7, // G
  keyMode: "major" as const,
  keyConfidence: 0.8,
};

describe("buildSuggestion", () => {
  it("pre-ticks confident readings for empty fields", () => {
    expect(buildSuggestion(song(), confident)).toMatchObject({
      tempo: "96", apply_tempo: "y",
      time: "3/4", apply_time: "y",
      audio_key: "G", key_check: "matches", key: "G", apply_key: "y",
    });
  });

  it("never pre-ticks fields that already have a value", () => {
    const row = buildSuggestion(song({ tempo: "120", timeSignature: "4/4", key: "G" }), confident);
    expect(row).toMatchObject({ apply_tempo: "", apply_time: "", apply_key: "", key: "" });
    expect(row.tempo).toBe("96");
  });

  it("leaves low-confidence readings and 2/4 unticked", () => {
    const row = buildSuggestion(song(), {
      ...confident, bpmConfidence: 0.3, beatsPerBar: 2, meterConfidence: 1,
    });
    expect(row).toMatchObject({ apply_tempo: "", time: "2/4", apply_time: "" });
    expect(row.note).toMatch(/6\/8/);
  });

  it("accounts for the capo: the chart sounds higher than written", () => {
    // Chart in G with capo 2 sounds in A.
    const row = buildSuggestion(song({ capo: 2 }), { ...confident, keyPitchClass: 9 });
    expect(row).toMatchObject({ audio_key: "A", key_check: "matches", key: "G", apply_key: "y" });
  });

  it("doesn't tick a key that disagrees with the chart", () => {
    const row = buildSuggestion(song(), { ...confident, keyPitchClass: 9 });
    expect(row).toMatchObject({ key_check: "recording +2 st", key: "A", apply_key: "" });
  });

  it("reports errors and missing results", () => {
    expect(buildSuggestion(song(), undefined).note).toBe("not analyzed yet");
    expect(buildSuggestion(song(), { youtubeId: "x", error: "video unavailable" }).note).toBe("video unavailable");
  });
});

describe("describeKeyMatch", () => {
  it("treats relative keys as related, not equal", () => {
    expect(describeKeyMatch(Key.parse("Em")!, Key.parse("G"), 0)).toBe("relative major/minor");
  });
  it("uses Czech H for B natural", () => {
    expect(describeKeyMatch(Key.parse("H")!, Key.parse("A"), 2)).toBe("matches");
  });
});

describe("CSV", () => {
  it("round-trips quotes, commas and Czech text", () => {
    const row = buildSuggestion(song(), confident);
    const [parsed] = parseCsv(toCsv([row]));
    expect(parsed).toEqual(row);
  });

  it("reads semicolon-separated files as saved by Czech Excel", () => {
    const rows = parseCsv("songId;tempo;apply_tempo\r\nsong;96;y\r\n");
    expect(rows).toEqual([{ songId: "song", tempo: "96", apply_tempo: "y" }]);
  });

  it("accepts common tick spellings", () => {
    expect(["y", "Y", "yes", "x", "1", "ano"].every(isTicked)).toBe(true);
    expect(["", "n", "no", "0"].some(isTicked)).toBe(false);
  });
});
