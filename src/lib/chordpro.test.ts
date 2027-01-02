import { describe, it, expect } from "vitest";
import {
  metadataDirectives,
  normalizeWhitespace,
  parseChordPro,
  parseMetadata,
  replaceRepetitions,
} from "./chordpro";
import { SongData } from "./songData";

describe("parseMetadata", () => {
  it("reads directives in any case, and the short title", () => {
    expect(parseMetadata("{TITLE: My Song}\r\n{startmelody: c1}\r\n{time:3/4}")).toEqual({
      title: "My Song", startMelody: "c1", timeSignature: "3/4",
    });
    expect(parseMetadata("{t: Short}")).toEqual({ title: "Short" });
  });

  it("ignores other directives and an unfinished capo", () => {
    expect(parseMetadata("{comment: hello}\n{capo: }\n[C]lyrics")).toEqual({});
    expect(parseMetadata("{capo: 0}")).toEqual({ capo: 0 });
  });
});

it("reads and writes one line per artist and per tag", () => {
  const sheet = "{title: Song}\n{artist: Ježek}\n{artist: Werich}\n{tag: musical}\n{tag: folk}\n\n[C]Text";
  const { metadata, chordpro } = parseChordPro(sheet);
  expect(metadata).toEqual({ title: "Song", artist: "Ježek; Werich", tags: "musical; folk" });
  expect(chordpro).toBe("[C]Text");
  const song = SongData.fromEditor({ ...metadata, title: "Song", artist: "Ježek; Werich", chordpro });
  expect(song.toChordpro()).toContain("{artist: Ježek}\n{artist: Werich}\n{tag: musical}\n{tag: folk}\n");
});

it("reads back every metadata directive that a downloaded sheet contains", () => {
  const metadata = {
    title: "Song", artist: "Artist", tags: "folk", featuredIn: "Rebelové", originalSong: "Sugar Town", key: "Am", capo: 2, tempo: "90",
    range: "c1-g2", language: "czech", startMelody: "c1 d1", timeSignature: "3/4",
  };
  expect(Object.keys(metadata).sort()).toEqual(Object.values(metadataDirectives).sort());
  const sheet = SongData.fromEditor({ ...metadata, chordpro: "[Am]Lyrics" }).toChordpro();
  expect(parseChordPro(sheet)).toEqual({ metadata, chordpro: "[Am]Lyrics" });
});

describe("replaceRepetitions", () => {
  it("converts [: :] bar repeats to repetition symbols", () => {
    expect(replaceRepetitions("[: la la :]")).toBe("𝄆 la la 𝄇");
  });

  it("converts |: :| and ||: :|| repeats", () => {
    expect(replaceRepetitions("|: la :|")).toBe("𝄆 la 𝄇");
    expect(replaceRepetitions("||: la :||")).toBe("𝄆 la 𝄇");
  });

  it("does not cross section boundaries", () => {
    const content =
      "{start_of_verse}[: la :]{end_of_verse}{start_of_chorus}[: da :]{end_of_chorus}";
    expect(replaceRepetitions(content)).toBe(
      "{start_of_verse}𝄆 la 𝄇{end_of_verse}{start_of_chorus}𝄆 da 𝄇{end_of_chorus}",
    );
  });
});

describe("normalizeWhitespace", () => {
  it("trims the whole content", () => {
    expect(normalizeWhitespace("\n\n  hello  \n\n")).toBe("hello");
  });

  it("inserts a blank line before a start_of directive", () => {
    expect(normalizeWhitespace("intro\n{start_of_verse}\nline")).toBe(
      "intro\n\n{start_of_verse}\nline",
    );
  });

  it("does not add a blank line before the very first line", () => {
    expect(normalizeWhitespace("{start_of_verse}\nline")).toBe(
      "{start_of_verse}\nline",
    );
  });

  it("drops an empty line immediately after entering a section", () => {
    const content = "{start_of_verse}\n\nline1\nline2\n{end_of_verse}";
    expect(normalizeWhitespace(content)).toBe(
      "{start_of_verse}\nline1\nline2\n{end_of_verse}",
    );
  });

  it("does not add empty lines before directives inside a section", () => {
    const content =
      "{start_of_verse}\n{comment: Riff}\nline1\n{comment: softly}\nline2\n{end_of_verse}";
    expect(normalizeWhitespace(content)).toBe(content);
  });

  it.each(["tab", "strumming 4/4"])("keeps a {start_of_%s} inside a section as its part", (head) => {
    const block = `{start_of_${head}}\nd du\n{end_of_${head.split(" ")[0]}}`;
    const section = `{start_of_verse}\nline1\n${block}\n{comment: softly}\n\nline2\n{end_of_verse}`;
    expect(normalizeWhitespace(section)).toBe(section);
    // but not one that stands on its own
    expect(normalizeWhitespace(`${block}\n${block}`)).toBe(`${block}\n\n${block}`);
  });

  it("separates a top-level directive from the section before it", () => {
    expect(
      normalizeWhitespace("{start_of_verse}\nline\n{end_of_verse}\n{comment: Solo}"),
    ).toBe("{start_of_verse}\nline\n{end_of_verse}\n\n{comment: Solo}");
  });

  it("preserves empty lines within a section body", () => {
    const content = "{start_of_verse}\nline1\n\nline2\n{end_of_verse}";
    expect(normalizeWhitespace(content)).toBe(
      "{start_of_verse}\nline1\n\nline2\n{end_of_verse}",
    );
  });
});

describe("parseChordPro", () => {
  it("separates the metadata and normalizes the text", () => {
    const result = parseChordPro(
      "{title: My Song}\n{key: C}\n{comment: intro}\n\n[: [C]la la :]\n{start_of_chorus}\n[C]da\n{end_of_chorus}",
    );
    expect(result).toEqual({
      metadata: { title: "My Song", key: "C" },
      chordpro: "{comment: intro}\n𝄆 [C]la la 𝄇\n\n{start_of_chorus}\n[C]da\n{end_of_chorus}",
    });
  });

  it("keeps lyrics that share a line with a directive", () => {
    expect(parseChordPro("[C]one {key: D}\n[D]two").chordpro).toBe("[C]one {key: D}\n[D]two");
  });
});
