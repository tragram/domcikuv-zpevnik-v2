import { describe, expect, it } from "vitest";
import { checkSheetReview, removeUnneededLabels, removeUnusedVerseNumbers, tidySheet } from "./sheet-review";

const section = (name: string, ...lines: string[]) =>
  [`{start_of_${name}}`, ...lines, `{end_of_${name.split(/[: ]/)[0]}}`].join("\n");
const sheet = (...parts: string[]) => parts.join("\n\n");
const fine = { missingText: [], newText: [], repeatedText: [], changedChords: [], unreadableChords: [], warnings: [] };

describe("removeUnusedVerseNumbers", () => {
  const numbered = sheet(section("verse: 1", "A"), section("verse:2.", "B"));

  it("removes numbers that nothing refers to, but no other labels", () => {
    expect(removeUnusedVerseNumbers(sheet(section("verse: 0", "I"), numbered, section("verse: Outro", "C"), "{chorus: 1}")))
      .toBe(sheet(section("verse: 0", "I"), section("verse", "A"), section("verse", "B"), section("verse: Outro", "C"), "{chorus: 1}"));
  });

  it("keeps all of them if one is recalled", () => {
    const recalled = sheet(numbered, "{verse: 2}");
    expect(removeUnusedVerseNumbers(recalled)).toBe(recalled);
  });

  it("keeps them if {verse} would start to mean another verse", () => {
    const mixed = sheet(section("verse", "First"), numbered, "{verse}");
    expect(removeUnusedVerseNumbers(mixed)).toBe(mixed);
  });
});

describe("removeUnneededLabels", () => {
  it("removes the label of the only chorus, also from its recalls", () => {
    expect(removeUnneededLabels(sheet(section("chorus: R", "A"), section("verse: V1", "B"), "{chorus: R}")))
      .toBe(sheet(section("chorus", "A"), section("verse", "B"), "{chorus}"));
  });

  it("keeps the labels if a recall would repeat another section without them", () => {
    const needed = sheet(section("chorus: R1", "A"), section("chorus: R2", "B"), "{chorus: R1}");
    expect(removeUnneededLabels(needed)).toBe(needed);
  });

  it("removes them if every recall repeats the latest section anyway", () => {
    expect(removeUnneededLabels(sheet(section("chorus: R1", "A"), "{chorus: R1}", section("chorus: R2", "B"), "{chorus: R2}")))
      .toBe(sheet(section("chorus", "A"), "{chorus}", section("chorus", "B"), "{chorus}"));
  });

  it("keeps names and the time signature", () => {
    const named = sheet(section("bridge: Pre-chorus", "A"), section("verse: Rec.", "B"), section("chorus: Outro", "C"));
    expect(removeUnneededLabels(named)).toBe(named);
    expect(removeUnneededLabels(section("interlude 4/4: I1", "[C]"))).toBe(section("interlude 4/4", "[C]"));
  });
});

it("tidies up repeat signs, spacing and chords inside syllables", () => {
  expect(tidySheet("{start_of_verse: 1}\n|: L[C]a la :|\n{end_of_verse}\n{chorus}"))
    .toBe("{start_of_verse}\n𝄆 [C]La la 𝄇\n{end_of_verse}\n\n{chorus}");
});

describe("checkSheetReview", () => {
  const chorus = ["[C]Krásný [F]černý oči [G]máš,", "[C]když se [G]usmíváš"];

  it("accepts broken lines, recalls, variants, repeats and added chords", () => {
    const original = sheet(
      section("verse: 1", "[Am]Nic mi neva[F]dí, [G]tak jako tvůj [C]pláč,"),
      section("chorus", ...chorus),
      section("verse: 2", "Jinak chodíš bez, to pro kluky je trest,"),
      section("verse", ...chorus),
      section("verse", "R: " + chorus[0], "[C]když se [G]nesměješ"),
      section("verse", "[E]Déšť padá", "[E]Déšť padá", "[E]Déšť padá"),
    );
    const result = sheet(
      section("verse", "[Am]Nic mi neva[F]dí,", "[G]tak jako tvůj [C]pláč,"),
      section("chorus", ...chorus),
      section("verse", "[Am]Jinak chodíš [F]bez,", "to [G]pro kluky je [C]trest,"),
      "{chorus}",
      "{start_of_variant: replace_last_line}\n[C]když se [G]nesměješ\n{end_of_variant}",
      "{chorus}",
      section("verse", "𝄆 [E]Déšť padá 𝄇 (3x)"),
    );
    expect(checkSheetReview(original, result)).toEqual(fine);
  });

  it("only accepts a moved chord if it was inside a syllable", () => {
    const original = section("verse", "Ř[C]ekni, že máš oč[F]i");
    expect(checkSheetReview(original, tidySheet(original))).toEqual(fine);
    const result = section("verse", "[C]Řekni, že máš [F]oči");
    expect(checkSheetReview(original, result)).toEqual({ ...fine, changedChords: ["[C]Řekni, že máš o[F]či"] });
  });

  // The AI once turned a verse made of two earlier ones into such a recall.
  it("finds a lost line even if it is sung elsewhere", () => {
    const first = ["[Am]Nic mi nevadí", "[G]pláč"];
    const second = ["[Am]Jinak chodíš bez", "[G]trest"];
    const original = sheet(section("verse", ...first), section("verse", ...second), section("verse", ...first));
    const result = sheet(section("verse", ...first), section("verse", ...second), "{verse}");
    expect(checkSheetReview(original, result).missingText).toEqual(first);
  });

  it("finds a variant that no longer fits after breaking lines", () => {
    const variant = "{start_of_variant: replace_last_line}\n[C]poslední řádek\n{end_of_variant}";
    const original = sheet(section("chorus", "První", "druhý, který je dlouhý"), variant, "{chorus}");
    const result = sheet(section("chorus", "První", "druhý,", "který je dlouhý"), variant, "{chorus}");
    expect(checkSheetReview(original, original)).toEqual(fine);
    // "druhý," is now sung in the recall too, although the variant replaced it.
    expect(checkSheetReview(original, result)).toEqual({ ...fine, repeatedText: ["druhý,"] });
  });

  it("finds rewritten words and moved, renamed or unknown chords", () => {
    const original = section("verse", "Bejval [D]jsem temnej", "[Hm]jak mrak [G]černej", "[A]a pil");
    const result = section("verse", "Býval [D]jsem temnej", "[Bm]jak mrak čer[G]nej", "[A]a [Refrén]pil");
    expect(checkSheetReview(original, result)).toEqual({
      ...fine,
      missingText: ["Bejval [D]jsem temnej"],
      newText: ["Býval [D]jsem temnej"],
      changedChords: ["[Hm]jak mrak [G]černej"],
      unreadableChords: ["Refrén"],
    });
  });

  it("finds changed tabs and new warnings", () => {
    const tab = section("tab", "e|--0--|", "B|--1--|");
    const original = sheet(tab, section("chorus: R", "La"), "{chorus: R}");
    expect(checkSheetReview(original, original.replace("0", "3").replace("{chorus: R}", "{chorus: R2}")))
      .toMatchObject({ missingText: [tab], warnings: [expect.stringContaining("R2")] });
  });
});
