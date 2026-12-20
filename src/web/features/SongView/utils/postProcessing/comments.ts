/** Adds spacing only to comments that are outside a recognised song section. */
export function markStandaloneComments(doc: Document): Document {
  for (const element of Array.from(doc.querySelectorAll(".comment"))) {
    const paragraph = element.closest(".paragraph");
    if (
      paragraph?.matches(".verse, .chorus, .bridge, .interlude")
    ) {
      continue;
    }
    element.closest(".row")?.classList.add("standalone-comment");
  }
  return doc;
}

/** Warnings are prose that should wrap, unlike comments, which scroll. */
export function markWarningComments(doc: Document) {
  for (const element of Array.from(doc.querySelectorAll(".comment"))) {
    if (element.textContent?.trim().startsWith("Warning:")) {
      element.classList.add("comment--warning");
    }
  }
}
