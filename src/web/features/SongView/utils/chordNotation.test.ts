import { describe, expect, it } from "vitest";
import { formatChord } from "./chordNotation";

describe("formatChord", () => {
  it("returns an empty string for falsy input", () => {
    expect(formatChord("")).toBe("");
  });

  it("keeps the qualities as written (each superscripted separately)", () => {
    expect(formatChord("Asus")).toBe("A<sup>sus</sup>");
    expect(formatChord("Asus2")).toBe("A<sup>sus</sup><sup>2</sup>");
    expect(formatChord("Cma7")).toBe("C<sup>ma</sup><sup>7</sup>");
    expect(formatChord("Cadd9")).toBe("C<sup>add</sup><sup>9</sup>");
  });

  it("writes every minor chord with m", () => {
    expect(formatChord("Ami")).toBe("Am");
    expect(formatChord("F#min7")).toBe("F<sup>♯</sup>m<sup>7</sup>");
    expect(formatChord("Comit3")).toBe("Comit3");
  });

  it("superscripts an altered extension as a whole", () => {
    expect(formatChord("Dm7b5")).toBe("Dm<sup>7♭5</sup>");
  });

  it("converts flat/sharp ASCII symbols to typographic ones", () => {
    expect(formatChord("Bb")).toBe('B<sup>♭</sup>');
    expect(formatChord("C#")).toBe('C<sup>♯</sup>');
  });

  it("superscripts numeric and other chord modifiers", () => {
    expect(formatChord("C7")).toBe('C<sup>7</sup>');
    expect(formatChord("Cdim")).toBe('C<sup>dim</sup>');
    expect(formatChord("C(add9)")).toBe('C<sup>(add9)</sup>');
  });

  it("leaves a bare major chord unmodified", () => {
    expect(formatChord("D")).toBe("D");
  });
});
