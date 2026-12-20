const NESTED_TAB_POSITION_PATTERN = /^%nested_tab_position:\s*(\d+)%$/;
const NESTED_TAB_SOURCE_PATTERN = /^%nested_tab_source:\s*(\d+)%$/;

/** Moves natively parsed, extracted tabs back to their marked section position. */
export function restoreNestedTabs(doc: Document): Document {
  const extractedTabs = new Map<string, { tab: Element; marker: Element }>();
  for (const element of Array.from(doc.querySelectorAll(".comment"))) {
    const match = element.textContent?.trim().match(NESTED_TAB_SOURCE_PATTERN);
    if (!match) continue;

    const markerParagraph = element.closest(".paragraph");
    const tab = markerParagraph?.previousElementSibling;
    if (tab?.classList.contains("tab") && markerParagraph) {
      extractedTabs.set(match[1], { tab, marker: markerParagraph });
    }
  }

  for (const element of Array.from(doc.querySelectorAll(".comment"))) {
    const match = element.textContent?.trim().match(NESTED_TAB_POSITION_PATTERN);
    if (!match) continue;

    const extracted = extractedTabs.get(match[1]);
    const target = element.closest(".row") || element;
    if (extracted && target.parentNode) {
      target.parentNode.replaceChild(extracted.tab, target);
      extracted.marker.remove();
    }
  }
  return doc;
}
