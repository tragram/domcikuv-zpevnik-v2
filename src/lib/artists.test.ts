import { expect, it } from "vitest";
import { joinList, splitList } from "./text-list";
import { artistsKey, formatArtists, formatSurnames, guessArtists } from "./artists";

it("joins and splits names, dropping empty ones", () => {
  expect(joinList([" Ježek ", "", "Werich"])).toBe("Ježek; Werich");
  expect(splitList("Ježek; Werich;")).toEqual(["Ježek", "Werich"]);
  expect(splitList("Simon & Garfunkel")).toEqual(["Simon & Garfunkel"]);
  expect(formatArtists("Ježek; Werich")).toBe("Ježek · Werich");
});

it("shortens only a long list of artists to surnames", () => {
  expect(formatSurnames("Jaroslav Ježek; Jiří Voskovec; Jan Werich")).toBe("Ježek · Voskovec · Werich");
  expect(formatSurnames("Chinaski; Xindl X; Slza; Miro Žbirka; Jelen")).toBe("Chinaski · Xindl X · Slza · Žbirka · Jelen");
  expect(formatSurnames("Kryštof; Tomáš Klus")).toBeUndefined();
  expect(formatSurnames("Hitmaker Šraja and his Fabulous Smítcovy Kvartet")).toBeUndefined();
});

it("compares artists regardless of order, case and accents", () => {
  expect(artistsKey("Voskovec; Ježek")).toBe(artistsKey("jezek;  VOSKOVEC"));
});

it("guesses several artists, but leaves the names of known acts alone", () => {
  expect(guessArtists("Dolly Parton/Miley Cyrus", true)).toEqual(["Dolly Parton", "Miley Cyrus"]);
  expect(guessArtists("Jelen, Jiří Pavlica & Hradišťan", false)).toEqual(["Jelen", "Jiří Pavlica", "Hradišťan"]);
  expect(guessArtists("Queen feat. David Bowie", false)).toEqual(["Queen", "David Bowie"]);
  expect(guessArtists("Mňága a Žďorp", true)).toBeUndefined();
  expect(guessArtists("AC/DC", false)).toBeUndefined();
  expect(guessArtists("Čechomor", false)).toBeUndefined();
});
