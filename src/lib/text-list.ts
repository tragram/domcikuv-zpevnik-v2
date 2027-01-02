/** Several values (artists, tags) share one text field; none of them may contain this. */
const SEPARATOR = ";";

export const splitList = (text: string): string[] =>
  text.split(SEPARATOR).map((value) => value.trim()).filter(Boolean);

export const joinList = (values: readonly string[]): string =>
  values.map((value) => value.trim()).filter(Boolean).join(`${SEPARATOR} `);
