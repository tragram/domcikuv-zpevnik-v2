/** Small DOM builders shared by the post-processing steps. */

export function createElement(
  doc: Document,
  className: string,
  text?: string,
): HTMLDivElement {
  const element = doc.createElement("div");
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/** The "×N" badge shown before a repeated part. */
export function createRepetitionCount(doc: Document, count: string): HTMLSpanElement {
  const badge = doc.createElement("span");
  badge.className = "repetition-count";
  const label = doc.createElement("span");
  label.className = "repetition-count-label";
  label.textContent = `×${count}`;
  badge.appendChild(label);
  return badge;
}
