import { describe, expect, it } from "vitest";
import { guessLanguage } from "./utils";

describe("guessLanguage", () => {
  it("detects Czech via diacritics", () => {
    expect(guessLanguage("Já bych řekl že")).toBe("czech");
  });

  it("tells Slovak from Czech when the lyrics have letters of both", () => {
    expect(guessLanguage("Keď ťa stretnem, ľúbim ťa")).toBe("slovak");
    expect(guessLanguage("Môžem ísť")).toBe("slovak");
    expect(guessLanguage("Žijem a nie som sám")).toBe("slovak");
    expect(guessLanguage("Život je náhoda")).toBe("czech");
    expect(guessLanguage("Řekla: ľúbim ťa")).toBe("czech");
  });

  it("detects English via common function words", () => {
    expect(
      guessLanguage("I know because I'm the one which would know the truth"),
    ).toBe("english");
  });

  it("detects Spanish via diacritics/keywords", () => {
    expect(guessLanguage("cuando también porque")).toBe("spanish");
  });

  it("detects Slovak via diacritics", () => {
    expect(guessLanguage("ôsmy ĺad ŕad ľan")).toBe("slovak");
  });

  it("returns undefined when nothing matches", () => {
    expect(guessLanguage("xyz 123")).toBeUndefined();
  });
});
