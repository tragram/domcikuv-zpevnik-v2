/** A row that holds only comments: no lyrics, chords, tabs or section marker. */
export function isCommentOnlyRow(row: Element): boolean {
  return (
    row.matches(".row") &&
    row.querySelector(".comment") !== null &&
    row.querySelector(".section-title, .tab") === null &&
    !Array.from(row.querySelectorAll(".lyrics, .chord")).some((cell) =>
      cell.textContent?.trim(),
    )
  );
}

/** Warnings are prose that should wrap, unlike comments, which scroll. */
export function markWarningComments(doc: Document) {
  for (const element of Array.from(doc.querySelectorAll(".comment"))) {
    if (element.textContent?.trim().startsWith("Warning:")) {
      element.classList.add("comment--warning");
    }
  }
}
