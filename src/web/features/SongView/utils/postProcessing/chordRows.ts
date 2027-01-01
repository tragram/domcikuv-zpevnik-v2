/**
 * Marks the lines where nothing is sung, only played: chords, repeat signs and
 * their counts. There are no lyrics that the chords could be above, so the CSS
 * puts them on the line itself.
 */
export function markChordRows(doc: Document): void {
  for (const row of Array.from(doc.querySelectorAll(".row"))) {
    const textOf = (selector: string) =>
      Array.from(row.querySelectorAll(selector), (cell) => cell.textContent).join(" ");
    const isSung = /\p{L}/u.test(textOf(".lyrics").replace(/\d+×/g, ""));
    if (!isSung && textOf(".column > .chord").trim()) row.classList.add("chord-row");
  }
}
