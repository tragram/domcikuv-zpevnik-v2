import { readFileSync } from "node:fs";
import postcss, { type Declaration, type Rule } from "postcss";
import { describe, expect, it } from "vitest";

const stylesheet = postcss.parse(
  readFileSync(new URL("./SongView.css", import.meta.url), "utf8"),
);

function declarationsFor(selector: string): Record<string, string> {
  const declarations: Record<string, string> = {};

  stylesheet.walkRules((rule: Rule) => {
    const selectors = rule.selector.split(",").map((item) => item.trim());
    if (!selectors.includes(selector)) return;

    rule.walkDecls((declaration: Declaration) => {
      declarations[declaration.prop] = declaration.value;
    });
  });

  return declarations;
}

describe("SongView comment layout", () => {
  it("keeps long comments out of auto-fit sizing and scrolls them horizontally", () => {
    expect(
      declarationsFor("#content-wrapper.measuring-container .comment"),
    ).toMatchObject({ width: "0" });

    expect(declarationsFor(".chord-sheet .comment")).toMatchObject({
      "white-space": "pre",
      "min-width": "0",
      "max-width": "100%",
      "overflow-x": "auto",
      "overflow-y": "clip",
    });
  });

  it("wraps warnings to the song's width without setting it or collapsing to zero while measured", () => {
    // width 0 alone made a warning a column of single characters during the
    // fit, so auto columns chose four columns at a tiny font
    expect(
      declarationsFor(".chord-sheet .comment.comment--warning"),
    ).toMatchObject({
      "white-space": "pre-wrap",
      width: "0",
      "min-width": "100%",
    });
  });
});

describe("SongView tabs", () => {
  it("never wraps a tab, not even zoomed in, but scrolls it horizontally", () => {
    expect(declarationsFor(".chord-sheet .tab .literal")["white-space"]).toBe("pre");
    expect(declarationsFor(".tab")).toMatchObject({
      "max-width": "100%",
      "overflow-x": "auto",
    });
  });
});

describe("SongView columns", () => {
  it("lays sections out as blocks, because Safari cuts lines in half when it splits a flexbox or grid into columns", () => {
    expect(declarationsFor(".chord-sheet").display).toBeUndefined();
    expect(declarationsFor(".paragraph")["break-inside"]).toBe("avoid-column");
    expect(declarationsFor(".row")["break-inside"]).toBe("avoid-column");
  });

  it("keeps pills inside their section, because what sticks out at the top of a column is drawn in the previous one", () => {
    expect(declarationsFor(".chord-sheet > *")["padding-block"]).toBe("var(--section-overhang)");
    // and the song takes up no more room for it
    expect(declarationsFor("#song-content-wrapper")["margin-block"]).toBe(
      "calc(-1 * var(--section-overhang))",
    );
  });
});

describe("SongView strumming", () => {
  it("never makes a column narrower than its chord, so that chords cannot overlap", () => {
    expect(declarationsFor(".strum-grid")["grid-template-columns"]).toBe(
      "repeat(var(--strum-span), max-content)",
    );
  });
});
