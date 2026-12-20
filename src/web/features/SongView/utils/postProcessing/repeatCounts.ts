import { createRepetitionCount } from "./dom";

/**
 * Turns a count written next to lyric repeat signs ("(2x) 𝄆 … 𝄇" or
 * "𝄆 … 𝄇 2x") into a badge before the opening sign.
 */
const REPEAT_COUNT_VALUE = String.raw`(?:[1-9]\d*\s*[x×]|[x×]\s*[1-9]\d*)`;
const PARENTHESIZED_REPEAT_COUNT = String.raw`\(\s*${REPEAT_COUNT_VALUE}\s*\)`;
const LEADING_REPEAT_COUNT = new RegExp(
  String.raw`(^|\s)(?:${PARENTHESIZED_REPEAT_COUNT}|${REPEAT_COUNT_VALUE})\s*$`,
  "iu",
);
const TRAILING_REPEAT_COUNT = new RegExp(
  String.raw`^\s*(?:${PARENTHESIZED_REPEAT_COUNT}|${REPEAT_COUNT_VALUE}(?=$|[\s.,;:!?…]))`,
  "iu",
);

export function formatExplicitRepeatCounts(doc: Document): void {
  for (const paragraph of doc.querySelectorAll(".paragraph")) {
    const openings: Element[] = [];
    for (const sign of paragraph.querySelectorAll(".lyrics > .repetition")) {
      if (sign.textContent === "𝄆") {
        openings.push(sign);
        continue;
      }
      if (sign.textContent !== "𝄇") continue;

      const opening = openings.pop();
      if (!opening) continue;

      const prefix = opening.previousSibling;
      const suffix = sign.nextSibling;
      const prefixText = prefix?.nodeType === Node.TEXT_NODE ? prefix.textContent ?? "" : "";
      const suffixText = suffix?.nodeType === Node.TEXT_NODE ? suffix.textContent ?? "" : "";
      const leading = prefixText.match(LEADING_REPEAT_COUNT);
      const trailing = suffixText.match(TRAILING_REPEAT_COUNT);
      const leadingCount = leading?.[0].match(/\d+/u)?.[0];
      const trailingCount = trailing?.[0].match(/\d+/u)?.[0];
      const count = leadingCount ?? trailingCount;
      if (!count) continue;

      opening.insertAdjacentElement("beforebegin", createRepetitionCount(doc, count));
      if (prefix && leading) {
        prefix.textContent = prefixText.slice(0, -leading[0].length) + leading[1];
      }
      if (suffix && trailing && trailingCount === count) {
        suffix.textContent = suffixText.slice(trailing[0].length);
      }
    }
  }
}
