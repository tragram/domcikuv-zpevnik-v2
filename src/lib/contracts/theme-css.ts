/**
 * The theme blocks of src/web/main.css and how an edit gets into them. Shared
 * by the colors page of /dev and the dev server, which saves the edits.
 */

// Selectors with whitespace around commas removed (the descendant space is kept).
export const THEME_BLOCK = {
  root: ":root",
  light: ":root,body",
  hc: ".high-contrast,.high-contrast body",
  hcLight: ".high-contrast:not(.dark),.high-contrast:not(.dark) body",
  dark: ".dark,.dark body",
  hcDark: ".dark.high-contrast,.dark.high-contrast body",
} as const;

export type CssEdit = { block: string; name: string; value: string };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The main.css source with edits applied: a declaration already in the target
 * block gets its value replaced in place, otherwise it is appended there.
 */
export function patchCss(source: string, edits: CssEdit[]) {
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  let css = source.replace(/\r\n/g, "\n");
  for (const { block, name, value } of edits) {
    const selector = block
      .split(",")
      .map((part) => escapeRe(part.trim()).replace(/ /g, "\\s+"))
      .join("\\s*,\\s*");
    const open = new RegExp(`(^|\\n)[ \\t]*${selector}\\s*\\{`).exec(css);
    if (!open) throw new Error(`main.css has no block for ${block}.`);
    const start = open.index + open[0].length;
    const end = css.indexOf("}", start);
    let body = css.slice(start, end);
    const declaration = new RegExp(`(\\n[ \\t]*${escapeRe(name)}[ \\t]*:[ \\t]*)[^;]*;`);
    body = declaration.test(body)
      ? body.replace(declaration, (_, head: string) => `${head}${value};`)
      : body.replace(/\s*$/, `\n  ${name}: ${value};\n`);
    css = css.slice(0, start) + body + css.slice(end);
  }
  return css.replace(/\n/g, eol);
}
