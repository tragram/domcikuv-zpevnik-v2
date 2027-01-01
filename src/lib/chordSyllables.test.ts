import { describe, expect, it } from "vitest";
import { moveChordsToSyllables } from "./chordSyllables";

describe("moveChordsToSyllables", () => {
  // "Ř" makes the language clear, as in a real sheet.
  const czech = (line: string) => moveChordsToSyllables(`Ř\n${line}`).slice(2);

  it("uses the language of the song, and guesses it only if there is none", () => {
    const sheet = "housenk[F]a";
    expect(moveChordsToSyllables(sheet, "czech")).toBe("housen[F]ka");
    expect(moveChordsToSyllables(`Ř ${sheet}`, "finnish")).toBe(`Ř ${sheet}`);
    expect(moveChordsToSyllables(`Ř ${sheet}`, "other")).toBe("Ř housen[F]ka");
  });

  it.each([
    // above the vowel, or a letter off
    ["d[B]upou", "[B]dupou"],
    ["sl[Ami]unce", "[Ami]slunce"],
    ["housenk[F]ové", "housen[F]kové"],
    ["obloho[E]u", "oblo[E]hou"],
    ["h[G]vězd[C]y", "[G]hvěz[C]dy"],
    // consonants that stay together, or not
    ["zac[C]hrání", "za[C]chrání"],
    ["pam[F]atka, pann[F]a", "pa[F]matka, pan[F]na"],
    ["dobr[G]ou, divadl[G]a", "do[G]brou, divad[G]la"],
    // prefixes
    ["post[C]avili, nezn[C]ají", "po[C]stavili, ne[C]znají"],
    // r and l can be sung too, and the last vowel has the rest of the word
    ["sm[C]rt, v[G]lk", "[C]smrt, [G]vlk"],
    ["sid[A]m", "[A]sidm"],
    // the second chord in a syllable is played later
    ["dl[C]o[G]uhá", "[C]dlo[G]uhá"],
    // between two words
    ["my[C] dva", "my [C]dva"],
  ])("moves chords to the start of the Czech syllable: %s", (before, after) => {
    expect(czech(before)).toBe(after);
    expect(czech(after)).toBe(after);
  });

  it.each([
    "[C]Krásný černý [F]oči [G]", // right already
    "se[C]stra ses[C]tra sest[C]ra, dob[C]rou", // a syllable can start in any of these places
    "po[C]učit, šampi[D]on", // two vowels, two syllables
    "Č[C]SSR, h[C]mm",
    "{start_of_strumming 4/4}\n[C]d du u[G]d\n{end_of_strumming}",
  ])("leaves the rest as it is: %s", (line) => {
    expect(czech(line)).toBe(line);
  });

  it("in other languages only moves chords to the start of a word", () => {
    const line = (...words: string[]) => words.join(" ");
    expect(moveChordsToSyllables(line("When you t[Am]ake the", "l[C]ove", "be[G]fore", "shoulde[C]rs", "won'[D]t")))
      .toBe(line("When you [Am]take the", "[C]love", "be[G]fore", "shoulde[C]rs", "[D]won't"));
  });
});
