import { describe, expect, it } from "vitest";
import { guessLanguage } from "./utils";

describe("guessLanguage", () => {
  it("detects Czech via diacritics", () => {
    expect(guessLanguage("Já bych řekl že")).toBe("czech");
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
