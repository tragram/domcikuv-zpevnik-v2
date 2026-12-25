import { describe, expect, it } from "vitest";
import {
  canBeEnglish,
  convertChord,
  convertChords,
  looksEnglish,
  parseNote,
  pitchClass,
  transposeChords,
  writeNote,
} from "./chords";
import { Key } from "./musicTypes";

const transpose = (chords: string, from: string, to: string) =>
  transposeChords(chords, Key.parse(from)!, Key.parse(to)!);

describe("notes", () => {
  it("reads every Czech way to write a note", () => {
    const tone = (name: string) => {
      const note = parseNote(name);
      return note === undefined ? undefined : pitchClass(note);
    };
    expect(["C", "Cis", "C♯", "Es", "Eb", "As", "Ges", "B", "Bb", "Hb", "H"].map(tone))
      .toEqual([0, 1, 1, 3, 3, 8, 6, 10, 10, 10, 11]);
    expect(["", "I", "Cx", "c"].map(tone)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("names notes in both notations", () => {
    expect([-3, -2, 5, 6, 9].map((note) => writeNote(note))).toEqual(["Eb", "B", "H", "F#", "D#"]);
    expect([-3, -2, 5].map((note) => writeNote(note, "english"))).toEqual(["Eb", "Bb", "B"]);
  });
});

describe("transposeChords", () => {
  it("transposes Es and As", () => {
    // Regression: the "s" was taken for a suffix, so As + 2 gave Hs
    expect(transpose("[As][Es7][Asdim]", "As", "B")).toBe("[B][F7][Bdim]");
    expect(transpose("[Gmi/Es][Em/Cis]", "G", "A")).toBe("[Ami/F][F#m/D#]");
  });

  it("does not mistake Asus and Esus for As and Es", () => {
    expect(transpose("[Asus4][Esus][Asus2/E]", "A", "H")).toBe("[Hsus4][F#sus][Hsus2/F#]");
  });

  it("keeps the spelling of a song in a flat key", () => {
    // "Nejkratší cesta" was shown as A# D# F G#
    const chords = "[B][Eb][F][Ab][Gm][Gb7]";
    expect(transpose(chords, "B", "B")).toBe(chords);
    expect(transpose("[A#][D#][F][G#]", "A#", "A#")).toBe("[B][Eb][F][Ab]");
  });

  it("uses flats in flat keys and sharps in sharp keys", () => {
    expect(transpose("[C][F][G][Am][Dm][B]", "C", "Es")).toBe("[Eb][Ab][B][Cm][Fm][Db]");
    expect(transpose("[C][F][G][Am][E][B]", "C", "E")).toBe("[E][A][H][C#m][G#][D]");
  });

  it("does not turn the sharps of a song in C or Am into flats", () => {
    const chords = "[C][F#m][G#dim][C#dim7][D/F#][A/C#]";
    expect(transpose(chords, "C", "C")).toBe(chords);
    expect(transpose("[Dm][A/C#]", "Dm", "Gm")).toBe("[Gm][D/F#]");
  });

  it("leaves everything that is not a chord", () => {
    const text = "[Bridge] [E Riff] [N.C.] [*pauza*] [spoken] [] C G";
    expect(transpose(text, "C", "D")).toBe(text);
    expect(transpose("[C add9][C6/9][(Am)][C G/H]", "C", "D")).toBe("[D add9][D6/9][(Hm)][D A/C#]");
  });

  it("gets back to the original after twelve steps", () => {
    const original = "[C][Dm][Em/G][F][G7][Am][B]";
    let key = Key.parse("C")!;
    let chords = original;
    for (let step = 0; step < 12; step++) {
      const next = key.transposed(1);
      chords = transposeChords(chords, key, next);
      key = next;
    }
    expect(chords).toBe(original);
  });
});

describe("converting between the Czech and English notation", () => {
  it("converts roots, bass notes and suffixes", () => {
    const czech = ["H", "B", "Hmi7", "B7", "D/H", "D/B", "H/H", "B/H", "Es/B", "Ami"];
    const english = ["B", "Bb", "Bmi7", "Bb7", "D/B", "D/Bb", "B/B", "Bb/B", "Eb/Bb", "Ami"];
    expect(czech.map((chord) => convertChord(chord, "czech", "english"))).toEqual(english);
    expect(english.map((chord) => convertChord(chord, "english", "czech")))
      .toEqual(czech.map((chord) => chord.replace("Es", "Eb")));
  });

  it("reads Bb in a Czech sheet as B flat", () => {
    expect(convertChord("Bb7", "czech", "english")).toBe("Bb7");
  });

  it("converts the key directive with its whole suffix", () => {
    expect(convertChords("{key:Hmi}\n[H]a", "czech", "english")).toBe("{key: Bmi}\n[B]a");
    expect(convertChords("{key: B}", "czech", "english")).toBe("{key: Bb}");
  });

  it("leaves words alone", () => {
    expect(convertChords("[Bridge] {comment: B}", "english", "czech")).toBe("[Bridge] {comment: B}");
  });
});

describe("recognising English sheets", () => {
  it("recognises a B that only fits as the English one", () => {
    expect(looksEnglish("[G]a [D]b [Em]c [Bm]d")).toBe(true);
    expect(looksEnglish("[E][A][B][C#m]")).toBe(true);
  });

  it("does not suspect Czech sheets", () => {
    expect(looksEnglish("[F][C][Gm][B]")).toBe(false);
    expect(looksEnglish("[G][C][Em][Am][D][F][B][Dm]")).toBe(false);
    // "Amazonka" uses both
    expect(looksEnglish("[G][Hm][Hm7][Bm7][Am][D]")).toBe(false);
    expect(looksEnglish("[G][D][Em]")).toBe(false);
  });

  it("allows converting only while the B is ambiguous", () => {
    expect(canBeEnglish("[Em][B7]")).toBe(true);
    expect(canBeEnglish(convertChords("[Em][B7]", "english", "czech"))).toBe(false);
    expect(canBeEnglish("[Dm][Bb]")).toBe(false);
    expect(canBeEnglish("[C]no such chord")).toBe(false);
  });
});
