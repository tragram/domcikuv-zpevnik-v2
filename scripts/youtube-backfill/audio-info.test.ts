import { describe, expect, it } from "vitest";

import { audioInfo, tempoHint, tempoOpinion, type AudioContext } from "./audio-info";

describe("tempo hints for the review page", () => {
  it("flags the usual beat-tracker mistakes", () => {
    expect(tempoHint(120, 0.2, 4, null, [])).toMatch(/couldn't lock on/);
    expect(tempoHint(188, 0.9, 6, null, [])).toMatch(/dotted quarter is ~63/);
    expect(tempoHint(214, 0.95, 4, null, [])).toMatch(/really ~107/);
    expect(tempoHint(150, 0.8, 3, null, [])).toMatch(/6\/8 at ~50/);
    expect(tempoHint(65, 0.86, 4, null, [])).toMatch(/slow.*half of ~130/);
    expect(tempoHint(70, 0.86, 4, "half", [138])).toMatch(/songbpm 138 \(double\)/);
    expect(tempoHint(110, 0.9, 4, "different", [140])).toMatch(/disagree/);
  });

  it("stays quiet when nothing looks wrong", () => {
    expect(tempoHint(127, 0.95, 4, "same", [126])).toBeNull();
    expect(tempoHint(100, 0.9, 4, null, [])).toBeNull();
    // A confirmed slow ballad isn't flagged.
    expect(tempoHint(65, 0.95, 4, "same", [65])).toBeNull();
  });
});

describe("tempo opinion", () => {
  it("applies the corrections the reviewer kept making", () => {
    expect(tempoOpinion(187.5, 0.85, 6, [])).toMatchObject({ tempo: 63, timeSignature: "6/8", level: "strong" });
    expect(tempoOpinion(214.3, 0.99, 4, [107])).toMatchObject({ tempo: 107, timeSignature: "4/4", level: "strong" });
    expect(tempoOpinion(118, 0.7, 4, [])).toMatchObject({ tempo: 118, level: "good" });
  });

  it("only flags the cases that went either way", () => {
    // Fast waltzes stayed in quarters, slow ballads stayed slow: leave the value, ask to listen.
    expect(tempoOpinion(200, 0.97, 3, [])).toMatchObject({ tempo: 200, timeSignature: "3/4", level: "check" });
    expect(tempoOpinion(69.8, 0.98, 4, [140])).toMatchObject({ tempo: 70, level: "check" });
    expect(tempoOpinion(176.5, 0.8, 4, [])).toMatchObject({ level: "check" });
    expect(tempoOpinion(120, 0.2, 4, [120])).toMatchObject({ level: "weak" });
  });
});

describe("comparing the key with the recording", () => {
  const context = (result: object): AudioContext => ({
    songs: new Map(), references: new Map(), notes: {},
    results: new Map([["video", { youtubeId: "video", keyPitchClass: 9, keyMode: "major", ...result } as never]]),
  });
  const compare = (key: string, capo: number | null, keyMode = "major") =>
    audioInfo("s", "video", context({ keyMode }), { key, capo })?.detected;

  it("uses the key and capo the song has now", () => {
    expect(compare("G", null)).toMatchObject({ key: "A", keyCheck: "recording +2 st", matchingCapo: 2 });
    expect(compare("G", 2)).toMatchObject({ keyCheck: "matches", matchingCapo: 2 });
  });

  it("suggests no capo for another mode or above the 7th fret", () => {
    expect(compare("G", null, "minor")?.matchingCapo).toBeNull();
    expect(compare("B", null)?.matchingCapo).toBeNull();
  });
});
