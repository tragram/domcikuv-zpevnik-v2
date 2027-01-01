// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { Key } from "src/lib/musicTypes";
import { SongData } from "src/lib/songData";
import { guessKey } from "./guessKey";
import { isAllowedStyle, renderSong } from "./songRendering";

function chords(chordpro: string, key: string | undefined, steps: number, czech = true) {
  const song = Object.assign(SongData.empty(), { chordpro, key: key && Key.parse(key) });
  const view = document.createElement("div");
  view.innerHTML = renderSong(song, steps, czech, guessKey(chordpro));
  return Array.from(view.querySelectorAll(".chord"), (chord) => chord.textContent)
    .filter(Boolean)
    .join(" ");
}

it("shows a song in a flat key with flats", () => {
  expect(chords("[B]a [Eb]b [F]c [Ab]d", "A#", 0)).toBe("B E♭ F A♭");
  expect(chords("[C]a [F]b [G]c", "C", 3)).toBe("E♭ A♭ B");
});

it("shows the chords as they are written, except for mi", () => {
  const written = "Cadd9 Asus2 D4 Dsus4 Ami7 Gmaj7 Gma7 G7sus Em/Cis";
  const sheet = written.replace(/\S+/g, "[$&]a");
  expect(chords(sheet, "G", 0)).toBe(written.replace("Cis", "C♯").replace("Ami7", "Am7"));
});

it("hides repeated chords also when their minors are written differently", () => {
  const verse = (minor: string) =>
    `{start_of_verse}\n[C]a [${minor}]b [G]c\n{end_of_verse}\n`;
  const song = Object.assign(SongData.empty(), { chordpro: verse("Ami7") + verse("Am7") });
  const view = document.createElement("div");
  view.innerHTML = renderSong(song, 0, true);
  expect(view.querySelectorAll(".repeated-chords")).toHaveLength(1);
  expect(view.querySelector(".force-shown")).toBeNull();
});

it("transposes Es and As, also without a stored key", () => {
  expect(chords("[As]a [Es7]b", undefined, 2)).toBe("B F7");
});

it("names the chords in the chosen notation", () => {
  expect(chords("[G]a [Hm]b [F/B]c", "G", 0, false)).toBe("G Bm F/B♭");
  expect(chords("{key: Hm}\n[Hm]a [F#7]b", undefined, 10)).toBe("Am E7");
});

it("guesses the key from the directive or the first chord", () => {
  const guess = (text: string) => guessKey(text)?.toString();
  expect(guess("{key: B}\n[C]a")).toBe("B");
  expect(guess("[Bridge]\n[Hmi7]a [C]b")).toBe("Hm");
  expect(guess("[Cmaj7]a")).toBe("C");
  expect(guess("no chords")).toBeUndefined();
});

// DOMPurify itself does not work in happy-dom (it even keeps scripts), so only
// the rule that its hook applies can be tested here
it("allows only the inline style that strumming emits", () => {
  const song = Object.assign(SongData.empty(), {
    chordpro: "{start_of_strumming}\n[C]du d\n{end_of_strumming}",
  });
  const styles = Array.from(renderSong(song, 0, true).matchAll(/style="([^"]*)"/g), (m) => m[1]);
  expect(styles).toContain("--strum-span: 5");
  expect(styles.every(isAllowedStyle)).toBe(true);

  expect(isAllowedStyle("position: fixed; inset: 0")).toBe(false);
  expect(isAllowedStyle("--strum-span: 2; position: fixed")).toBe(false);
  expect(isAllowedStyle("--strum-span: 2\n; color: red")).toBe(false);
  expect(isAllowedStyle("--strum-span: url(https://example.com)")).toBe(false);
});
