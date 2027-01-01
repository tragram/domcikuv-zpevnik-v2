// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { SongData } from "src/lib/songData";
import { renderSong } from "../songRendering";

it("marks only the lines where nothing is sung", () => {
  const isChordRow = (line: string, section = "verse") => {
    const chordpro = `{start_of_${section}}\n${line}\n{end_of_${section}}`;
    const view = document.createElement("div");
    view.innerHTML = renderSong(Object.assign(SongData.empty(), { chordpro }), 0, true);
    return view.querySelector(".row")?.matches(".chord-row");
  };
  expect(isChordRow("[C][G]")).toBe(true);
  expect(isChordRow("𝄆 [C][G] 𝄇 (4x)")).toBe(true);
  expect(isChordRow("[C]//[G]")).toBe(true);

  expect(isChordRow("[C]La [G]")).toBe(false);
  expect(isChordRow("𝄆 [C]á 𝄇")).toBe(false);
  expect(isChordRow("La")).toBe(false);
  expect(isChordRow("[C]d du", "interlude")).toBe(false);
});
