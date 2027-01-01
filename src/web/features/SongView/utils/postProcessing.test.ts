// @vitest-environment happy-dom
import { ChordProParser, HtmlDivFormatter } from "chordsheetjs";
import { describe, expect, it } from "vitest";
import { convertChords } from "src/lib/chords";
import { formatChordpro } from "src/lib/formatChordpro";
import { convertHTMLChordNotation } from "./chordNotation";
import { compareChordLists, postProcessChordPro } from "./postProcessing";
import { preparseDirectives } from "./preparseChordpro";

/**
 * Runs the render pipeline (preparse -> ChordSheetJS -> postprocess) and
 * summarises each rendered paragraph for assertions.
 */
function renderSections(chordpro: string) {
  const doc = renderDocument(chordpro);
  return Array.from(doc.querySelectorAll(".paragraph")).map((p) => ({
    classes: Array.from(p.classList),
    chords: Array.from(p.querySelectorAll(".chord"))
      .map((c) => c.textContent?.trim() ?? "")
      .filter(Boolean),
    hidden: p.classList.contains("repeated-chords"),
    forceShown: Array.from(p.querySelectorAll(".chord.force-shown")).map(
      (c) => c.textContent?.trim() ?? "",
    ),
  }));
}

function renderDocument(chordpro: string) {
  const song = new ChordProParser().parse(preparseDirectives(chordpro.trim()));
  const html = new HtmlDivFormatter({ normalizeChords: false }).format(song);
  const processed = postProcessChordPro(convertHTMLChordNotation(html));
  return new DOMParser().parseFromString(processed, "text/html");
}

describe("strumming blocks (via postProcessChordPro)", () => {
  /** Each strumming line as text: chords in brackets, arrows, counts in parens. */
  const strumRows = (root: ParentNode) =>
    Array.from(root.querySelectorAll(".strum-line"), (row) =>
      Array.from(
        row.querySelectorAll(
          ".strum-slot, .strum-bar, .strum-repeat, .repetition-count",
        ),
        (element) => {
          if (element.matches(".strum-bar")) return "|";
          if (element.matches(".repetition-count")) return element.textContent;
          if (element.matches(".strum-repeat")) return (element as HTMLElement).dataset.symbol;
          const chord = element.querySelector(".chord")?.textContent;
          const stroke =
            element.querySelector<HTMLElement>(".strum-stroke")?.dataset.symbol ?? "";
          const accent = element.matches(".strum-slot--accented") ? "!" : "";
          const muted = /muted/.test(element.className) ? "×" : "";
          const count = element.querySelector(".strum-count")?.textContent;
          return `${chord ? `[${chord}]` : ""}${stroke}${accent}${muted}${count ? `(${count})` : ""}`;
        },
      ).join(" "),
    );

  it("renders strum lines with chords, counts, bars and repeats", () => {
    const doc = renderDocument(`
{start_of_strumming 4/4}
𝄆 [C]d du -u W | [G]D dU m ux 𝄇 (2x)
{end_of_strumming}`);
    expect(strumRows(doc)).toEqual([
      "2× 𝄆 [C]↓(1) ↓(2) ↑(&) ·(3) ↑(&) ↓!×(4) | [G]↓!(1) ↓(2) ↑!(&) ↑×(3) ↑✕(4) 𝄇",
    ]);
    expect(doc.body.textContent).not.toContain("%");
  });

  it("leaves everything outside a block alone", () => {
    const doc = renderDocument(`
{start_of_verse}
[C]Before
{start_of_strumming}
d du
{end_of_strumming}
[G]du du
{end_of_verse}
{start_of_interlude 4/4}
[C]d du
{end_of_interlude}`);
    expect(strumRows(doc)).toEqual(["↓(1) ↓(2) ↑(&)"]);
    const verse = doc.querySelector(".paragraph.verse")!;
    expect(Array.from(verse.children, (row) => row.classList.contains("strum-row")))
      .toEqual([false, true, false]);
  });

  it("keeps the name of a section above a pattern without chords", () => {
    const doc = renderDocument(`
{start_of_chorus: R1}
{start_of_strumming}
d du
{end_of_strumming}
[G]Only line
{end_of_chorus}`);
    const chorus = doc.querySelector(".paragraph.chorus")!;
    expect(chorus.firstElementChild?.classList).toContain("section-marker--stacked");
    expect(chorus.querySelector(".strum-row ~ .row")?.textContent).toContain("Only");
  });

  it("does not take the pattern's chords for a part of the progression", () => {
    const verses = renderSections(`
{start_of_verse}
{start_of_strumming}
[C]d du [G]d du
{end_of_strumming}
[C]One [G]two [Am]three
{end_of_verse}
{start_of_verse}
[C]Four [G]five [Am]six
{end_of_verse}`);
    expect(verses.map(({ hidden }) => hidden)).toEqual([false, true]);
  });

  it("marks interludes, and their recalls, that have nothing but strumming", () => {
    const marks = (extra: string) =>
      Array.from(renderDocument(`
{start_of_interlude: I1}
{start_of_strumming}
[C]d du
{end_of_strumming}${extra}
{end_of_interlude}
[C]Lyrics
{interlude: I1}`).querySelectorAll(".paragraph.interlude"), (paragraph) =>
        paragraph.classList.contains("strumming-only"));
    expect(marks("")).toEqual([true, true, true]);
    expect(marks("\n[C][G]")).toEqual([false, false, false]);
  });

  it("leaves the time signature beside the pattern, except in interludes", () => {
    const doc = renderDocument(`
{start_of_chorus: R1}
{start_of_strumming 3/4}
d d d
{end_of_strumming}
Lyrics
{end_of_chorus}`);
    expect(doc.querySelector(".strum-time")?.parentElement?.classList).toContain("strum-row");
  });

  it("keeps chord-only lines as they were", () => {
    const doc = renderDocument(`
{start_of_interlude}
{start_of_strumming}
𝄆 [C][G] 𝄇 (2x)
d du
{end_of_strumming}
{end_of_interlude}`);
    expect(doc.querySelectorAll(".strum-row")).toHaveLength(1);
    expect(
      Array.from(
        doc.querySelectorAll(".interlude .column .chord"),
        (c) => c.textContent,
      ).filter(Boolean),
    ).toEqual(["C", "G"]);
  });

  it("renders strumming in the expanded copy of a recalled interlude too", () => {
    const doc = renderDocument(`
{start_of_interlude: I1}
{start_of_strumming 3/4}
[Am]d du du
{end_of_strumming}
{end_of_interlude}
[C]Lyrics
{interlude: I1}`);
    expect(strumRows(doc)).toEqual([
      "[Am]↓(1) ↓(2) ↑(&) ↓(3) ↑(&)",
      "[Am]↓(1) ↓(2) ↑(&) ↓(3) ↑(&)",
    ]);
  });

  it("puts consecutive lines on one grid whose measures all have the same columns", () => {
    const doc = renderDocument(`
{start_of_strumming}
𝄆 [C]du -u d d 𝄇 (3x) [G]d d d d
[Am]d udu
{comment: Slower}
[F]d d |
{end_of_strumming}`);
    expect(strumRows(doc)).toEqual([
      "3× 𝄆 [C]↓(1) ↑(&) ·(2) ↑(&) ↓(3) ↓(4) 𝄇 [G]↓(1) ↓(2) ↓(3) ↓(4)",
      "[Am]↓(1) ↑(2) ↓(&) ↑(a)",
      "[F]↓(1) ↓(2) |",
    ]);
    // the comment splits the strumming into two grids
    const grids = Array.from(doc.querySelectorAll(".strum-row > .strum-grid"));
    expect(grids.map((grid) => grid.querySelectorAll(".strum-line").length)).toEqual([2, 1]);

    const span = (element: Element) =>
      Number(element.getAttribute("style")?.match(/^--strum-span: (\d+)$/)?.[1]);
    const measures = Array.from(grids[0].querySelectorAll(".strum-measure"));
    // strokes at 1, 1½, 2, 2⅓, 2½, 2⅔, 3 and 4
    // each measure fills all 8 stroke columns
    expect(measures.map((measure) =>
      Array.from(measure.querySelectorAll(".strum-slot"), span),
    )).toEqual([[1, 1, 2, 2, 1, 1], [2, 4, 1, 1], [2, 1, 2, 3]]);
    expect(span(grids[0])).toBe(20);
  });

  it("keeps a count and chords that have no measure of their own", () => {
    const doc = renderDocument(`
{start_of_strumming}
𝄆 [C]d d
[G]d d 𝄇 (2x)
| d d | [Am]d d [F]
{end_of_strumming}`);
    expect(strumRows(doc)).toEqual([
      "𝄆 [C]↓(1) ↓(2)",
      "[G]↓(1) ↓(2) 𝄇 2×",
      "↓(1) ↓(2) | [Am]↓(1) ↓(2) | [F]",
    ]);
  });

  it.each([
    { name: "I", lines: "[C]d d\n[G]d d", recalls: "", parent: "section-marker--single" },
    { name: "Solo", lines: "[C]d d", recalls: "", parent: "section-marker--horizontal" },
    { name: "Solo", lines: "[C]d d\n[G]d d", recalls: "", parent: "section-marker--stacked" },
    { name: "I", lines: "[C]d d", recalls: "\n{interlude: I}", parent: "section-marker--single" },
  ])("puts the time signature under the section's name ($parent)", ({ name, lines, recalls, parent }) => {
    const doc = renderDocument(
      `{start_of_interlude: ${name}}\n{start_of_strumming 2/4}\n${lines}\n{end_of_strumming}\n{end_of_interlude}${recalls}`,
    );
    const times = doc.querySelectorAll(".strum-time");
    expect(Array.from(times, (time) => time.textContent)).toEqual(["24"]);
    expect(times[0].parentElement?.classList).toContain(parent);
  });

  it("shows the time signature only when it differs from the song's", () => {
    const source = "{start_of_strumming 4/4}\n[C]d d d d\n{end_of_strumming}";
    const html = new HtmlDivFormatter().format(new ChordProParser().parse(preparseDirectives(source)));
    expect(postProcessChordPro(html, undefined, "4/4")).not.toContain("strum-time");
    expect(postProcessChordPro(html, undefined, "3/4")).toContain("strum-time");
    expect(postProcessChordPro(html, undefined, "4/4")).not.toContain("%strumming");
  });

  it.each([
    { name: "I", lines: "[C]d d\n[G]d d", layout: "section-marker--single" },
    { name: "I", lines: "[C]d d", layout: "section-marker--single" },
    { name: "Intro", lines: "[C]d d\n[G]d d", layout: "section-marker--stacked" },
    { name: "Intro", lines: "[C]d d", layout: "section-marker--horizontal" },
  ])("puts strumming beside a bar if the name fits ($name, $layout)", ({ name, lines, layout }) => {
    const doc = renderDocument(`{start_of_interlude: ${name}}\n{start_of_strumming}\n${lines}\n{end_of_strumming}\n{end_of_interlude}`);
    expect(doc.querySelector(`.${layout}`)?.textContent).toBe(name);
  });
});

describe("recalls after a line outside any section", () => {
  it.each(["verse", "chorus", "bridge", "interlude"])(
    "keep the %s class on the expanded copy",
    (type) => {
      const sections = renderSections(`
{start_of_${type}: X1}
[Am]Text
{end_of_${type}}
[C]Loose line
{${type}: X1}`);
      const expanded = sections.find((s) => s.classes.includes("expanded-section"));
      expect(expanded?.classes).toContain(type);
    },
  );

  it("warns in the interlude about wrong measures, but not about lyrics", () => {
    const doc = renderDocument(`
{start_of_interlude}
{start_of_strumming 3/4}
d du
{end_of_strumming}
[A][G] A. I. D. S.
{end_of_interlude}`);
    const text = doc.body.textContent ?? "";
    expect(text).toContain("Measure 1 has 2 beats instead of 3. (d du)");
    expect(text).toContain("S.");
    // warnings are marked so that they wrap instead of scrolling
    expect(doc.querySelectorAll(".comment.comment--warning")).toHaveLength(1);
  });

  it("marks interludes with lyrics, and their recalls, so that they stay without chords", () => {
    const marks = (line: string) =>
      Array.from(renderDocument(
        `{start_of_interlude: I1}\n${line}\n{end_of_interlude}\n[C]Text\n{interlude: I1}`,
      ).querySelectorAll(".paragraph.interlude"), (paragraph) => paragraph.classList.contains("sung"));
    expect(marks("[C]Hop hop")).toEqual([true, true, true]);
    expect(marks("𝄆 [C][G] 𝄇 (2x)\n{comment: Solo}")).toEqual([false, false, false]);
    expect(marks("{start_of_strumming}\nd du\n{end_of_strumming}")).toEqual([false, false, false]);
  });
});

describe("line-wrapping groups (via postProcessChordPro)", () => {
  const texts = (doc: Document, selector: string) =>
    Array.from(doc.querySelectorAll(selector), (group) =>
      Array.from(group.querySelectorAll(".lyrics"), (l) => l.textContent).join("|"),
    );

  it("gives every word a column and groups words split by a chord", () => {
    const doc = renderDocument("[C]Hello my lo[G]ve, [Am]we will st[F]ay[C]ed on");
    expect(texts(doc, ".row")).toEqual(["Hello |my |lo|ve, |we |will |st|ay|ed |on"]);
    expect(texts(doc, ".row > .word")).toEqual(["lo|ve, ", "st|ay|ed "]);
  });

  it("groups a split word with its own pieces only, not the phrase before it", () => {
    const doc = renderDocument("[Am]Nevěděli, co to vlastně zn[C]amená");
    expect(texts(doc, ".row > .word")).toEqual(["zn|amená"]);
    expect(texts(doc, ".row")).toEqual(["Nevěděli, |co |to |vlastně |zn|amená"]);
  });

  it("does not split lyrics that contain markup", () => {
    const html = postProcessChordPro(
      '<div class="row"><div class="column"><div class="chord">G</div>' +
        '<div class="lyrics">x <span class="repetition">𝄆</span> y z</div></div></div>',
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelectorAll(".lyrics")).toHaveLength(1);
  });

  it("keeps a trailing chord without a syllable with the last word", () => {
    const doc = renderDocument("[C]co se dělat může [Hm7]");
    const word = doc.querySelector(".row > .word");
    expect(word?.querySelector(".chord:not(:empty)")?.textContent).toBe("Hm7");
    expect(word?.querySelector(".lyrics")?.textContent).toBe("může ");
  });

  it("does not group words when chords stand between them", () => {
    const doc = renderDocument("[C]Hello [G]world [Am] [F]again");
    expect(doc.querySelector(".word")).toBeNull();
  });

  it("keeps a section marker with the first word", () => {
    const doc = renderDocument(`
{start_of_chorus: R}
[C]Only one [G]line
{end_of_chorus}
    `);
    const word = doc.querySelector(".row > .word");
    expect(word?.querySelector(".section-marker")).not.toBeNull();
    expect(word?.querySelector(".lyrics")?.textContent).toBe("Only ");
  });
});

it.each([
  { directive: "bridge", name: "B1", sideways: false },
  { directive: "chorus", name: "R1", sideways: false },
  { directive: "chorus", name: "R12", sideways: true },
  { directive: "chorus", name: "Sólo", sideways: true },
])("lays out $name vertically when its full section is visible", ({ directive, name, sideways }) => {
  const doc = renderDocument(`
{start_of_${directive}: ${name}}
[C]First line
[G]Second line
{end_of_${directive}}

{start_of_verse}
Another verse
{end_of_verse}

{${directive}: ${name}}
  `);

  const definition = doc.querySelector(`.${directive}:not(.expanded-section, .shorthand-section)`);
  const expanded = doc.querySelector(`.${directive}.expanded-section`);
  for (const section of [definition, expanded]) {
    const marker = section?.querySelector(":scope > .section-marker--stacked");
    expect(marker?.textContent).toBe(name);
    expect(marker?.classList.contains("section-marker--sideways")).toBe(sideways);
    expect(section?.querySelectorAll(".section-definition-content > .row:has(.lyrics)")).toHaveLength(2);
  }
  const shorthandMarker = doc.querySelector(".shorthand-section .section-marker--horizontal");
  expect(shorthandMarker?.textContent).toBe(name);
  expect(shorthandMarker?.closest(".row")).not.toBeNull();
});

it.each(["R", "1", "Outro"])("uses an inline %s pill for a single song line even with a comment", (name) => {
  const doc = renderDocument(`
{start_of_chorus: ${name}}
{comment: Sing softly}
[C]Only one line
{end_of_chorus}
  `);

  const marker = doc.querySelector(".chorus .section-marker--horizontal");
  expect(marker?.textContent).toBe(name);
  expect(marker?.classList.contains("section-marker--one-character")).toBe(name.length === 1);
  const cells = marker?.closest(".row")?.querySelectorAll(".lyrics") ?? [];
  expect(Array.from(cells, (cell) => cell.textContent).join("")).toBe("Only one line");
  expect(doc.querySelector(".section-definition-content")).toBeNull();
});

it("uses a circular badge for a collapsed chorus containing only its marker", () => {
  const doc = renderDocument(`
{start_of_chorus}
[C]First line
[G]Second line
{end_of_chorus}

{start_of_verse}
Another verse
{end_of_verse}

{chorus}
  `);

  const badges = doc.querySelectorAll(".section-marker--horizontal.section-marker--one-character");
  expect(badges).toHaveLength(1);
  expect(badges[0].closest(".shorthand-section")).not.toBeNull();
});

it.each(["", "R1"])("shows the total count ahead of a chorus and beside its collapsed recall (%s)", (name) => {
  const chorus = name ? `{chorus: ${name}}` : "{chorus}";
  const doc = renderDocument(`
${name ? `{start_of_chorus: ${name}}` : "{start_of_chorus}"}
[C]First line
[G]Second line
{end_of_chorus}
${chorus}
${chorus}

{start_of_verse}
Another verse
{end_of_verse}

${chorus}
${chorus}
  `);

  const definition = doc.querySelector(".chorus:not(.expanded-section, .shorthand-section)");
  const expanded = doc.querySelector(".expanded-section");
  for (const [section, count] of [[definition, "3×"], [expanded, "2×"]] as const) {
    // in the bar with a long name, after a single letter; never on a line of its own
    const counts = section?.querySelectorAll(
      ".section-marker--stacked > .repetition-count, .section-marker--single + .repetition-count",
    );
    expect(Array.from(counts ?? [], (element) => element.textContent)).toEqual([count]);
    const rows = section?.querySelectorAll(".row:has(.lyrics)") ?? [];
    expect(rows).toHaveLength(2);
    const lyrics = rows[0].querySelectorAll(".lyrics");
    expect(Array.from(lyrics, (cell) => cell.textContent).join("")).toBe("First line");
  }

  const collapsed = doc.querySelector(".shorthand-section");
  expect(collapsed?.querySelector(".section-marker + .repetition-count")?.parentElement?.textContent).toBe(`${name || "R"}2×`);
  expect(collapsed?.querySelector(".lyrics")).toBeNull();
});

it("shows a count even when the repeated section has no label", () => {
  const doc = renderDocument(`
{start_of_verse}
Only line
{end_of_verse}
{verse}
  `);

  const row = doc.querySelector(".verse > .row");
  expect(row?.querySelector(".repetition-count")?.textContent).toBe("2×");
  expect(row?.textContent).toBe("2×Only line");
});

it("styles the count before the opening sign of a multiline lyric repeat", () => {
  const source = `
{start_of_verse}
𝄆 [D]Vysyp ten [A]popel, kamará[Em]de,
do bílé [G]vody, vo[D]dy / Heja hej...
Vyhasnul [A]kotel a náhoda
[Emi]je štěstí od podko[G]vy. [G/F#][G] 𝄇 (3x)
{end_of_verse}
  `;
  const doc = renderDocument(convertChords(formatChordpro(source), "czech", "english"));

  const rows = doc.querySelectorAll(".verse > .row");
  expect(rows).toHaveLength(4);
  const opening = rows[0].querySelector(".lyrics > .repetition-count + .repetition");
  expect(opening?.previousElementSibling?.textContent).toBe("3×");
  expect(opening?.textContent).toBe("𝄆");
  expect(rows[3].querySelector(".lyrics > .repetition")?.parentElement?.textContent).toBe("𝄇");
  const chords = Array.from(rows[3].querySelectorAll(".chord"), (chord) => chord.textContent);
  expect(chords.filter(Boolean)).toEqual(["Em", "G", "G/F♯", "G"]);
});

it.each(["3x 𝄆", "(3x) 𝄆", "3x |:"])("recognizes a leading count with %s in Na Hotelu v Olomouci", (start) => {
  const end = start.endsWith("𝄆") ? "𝄇" : ":|";
  const source = `
{start_of_chorus}
${start} [Em]Na, [Hm]na, na…[D][A] ${end}
[Em]Na, na, [G]na… [D][A]
{end_of_chorus}
  `;
  const doc = renderDocument(convertChords(formatChordpro(source), "czech", "english"));

  const [repeated, following] = doc.querySelectorAll(".chorus > .row");
  const opening = repeated.querySelector(".repetition-count + .repetition");
  expect(opening?.parentElement?.textContent?.trim()).toBe("3×𝄆");
  expect(repeated.querySelectorAll(".repetition")[1]?.textContent).toBe("𝄇");
  const followingLyrics = Array.from(following.querySelectorAll(".lyrics"), (cell) => cell.textContent);
  expect(followingLyrics.join("").trim()).toBe("Na, na, na…");
  expect(following.querySelector(".repetition, .repetition-count")).toBeNull();
});

it.each(["x3", "3x", "(x3)", "×3"])("moves the trailing count %s to the opening repeat sign", (count) => {
  const doc = renderDocument(`𝄆 [C]Sing 𝄇 ${count} then stop`);

  expect(doc.querySelector(".repetition-count + .repetition")?.previousElementSibling?.textContent).toBe("3×");
  expect(doc.body.textContent).toContain("𝄇 then stop");
});

it("keeps lyrics that start with a count-like word after a closing sign", () => {
  const doc = renderDocument("𝄆 Sing 𝄇 x3rd 𝄆 play 𝄇 3xylophones");

  expect(doc.querySelector(".repetition-count")).toBeNull();
  expect(doc.body.textContent).toContain("𝄇 x3rd");
  expect(doc.body.textContent).toContain("𝄇 3xylophones");
});

it("keeps explicit repeat counts scoped to their paired signs", () => {
  const doc = renderDocument(`
{start_of_verse}
Before 𝄆 one 𝄇 (3x) between 𝄆 two 𝄇 (4×) after
𝄆 No explicit count here 𝄇
Unclosed 6x 𝄆
{end_of_verse}
{start_of_verse}
Unmatched 𝄇 (5x)
{end_of_verse}
  `);

  const openings = doc.querySelectorAll(".repetition-count + .repetition");
  expect(Array.from(openings, (sign) => sign.previousElementSibling?.textContent)).toEqual(["3×", "4×"]);
  expect(doc.body.textContent).toContain("𝄇 after");
  expect(doc.body.textContent).toContain("Unclosed 6x 𝄆");
  expect(doc.body.textContent).toContain("Unmatched 𝄇 (5x)");
});

describe("detectRepeatedChordPatterns (via postProcessChordPro)", () => {
  it("keeps a comment before a section out of it, and one inside it in", () => {
    const parse = (chordpro: string) => {
      const song = new ChordProParser().parse(preparseDirectives(chordpro));
      const html = postProcessChordPro(new HtmlDivFormatter().format(song));
      return new DOMParser().parseFromString(html, "text/html");
    };
    const commentParagraphs = (doc: Document) =>
      Array.from(doc.querySelectorAll(".comment"), (comment) =>
        comment.closest(".paragraph")?.className,
      );

    const before = parse(`
{comment: Riff (4x)}
{comment: Fast}
{start_of_verse}
[C]First line
{end_of_verse}
    `.trim());
    // both comments share one note; the verse keeps its type
    expect(commentParagraphs(before)).toEqual(["paragraph note", "paragraph note"]);
    expect(before.querySelectorAll(".paragraph.verse")).toHaveLength(1);

    const inside = parse(`
{start_of_verse}
{comment: Riff (4x)}
[C]First line
{end_of_verse}
    `.trim());
    expect(commentParagraphs(inside)).toEqual(["paragraph verse"]);
  });

  it("hides the chords of a repeated verse with a comment before it", () => {
    const doc = new DOMParser().parseFromString(
      postProcessChordPro(
        new HtmlDivFormatter().format(
          new ChordProParser().parse(
            preparseDirectives(`
{start_of_verse}
[G]One [Em]two [D]three [G]four
{end_of_verse}

{comment: Riff (4x)}

{start_of_verse}
[G]Five [Em]six [D]seven [G]eight
{end_of_verse}
            `.trim()),
          ),
        ),
      ),
      "text/html",
    );
    const verses = doc.querySelectorAll(".paragraph.verse");
    expect(verses).toHaveLength(2);
    expect(verses[1].classList.contains("repeated-chords")).toBe(true);
  });

  it("puts a comment after the line that a section name leads", () => {
    const song = new ChordProParser().parse(
      preparseDirectives(`
{start_of_interlude: Intro}
{comment: Riff (6x)}
[D]
{end_of_interlude}
      `.trim()),
    );
    const doc = new DOMParser().parseFromString(
      postProcessChordPro(new HtmlDivFormatter().format(song)),
      "text/html",
    );
    const rows = Array.from(doc.querySelectorAll(".paragraph > .row"));
    expect(rows.map((row) => row.textContent?.trim())).toEqual([
      "IntroD",
      "Riff (6x)",
    ]);

    // a comment before the section stays above it
    const before = new ChordProParser().parse(
      preparseDirectives(`
{comment: Careful}
{start_of_chorus}
Cestu [G]znám
{end_of_chorus}
      `.trim()),
    );
    const beforeDoc = new DOMParser().parseFromString(
      postProcessChordPro(new HtmlDivFormatter().format(before)),
      "text/html",
    );
    expect(
      beforeDoc.querySelector(".paragraph > .row")?.textContent?.trim(),
    ).toBe("Careful");
  });

  it("keeps tabs inside their enclosing section", () => {
    const song = new ChordProParser().parse(
      preparseDirectives(`
{start_of_verse}
[Am]Before
{start_of_tab}
e|--0--    3x--|
B|--1--|
{end_of_tab}
[E]After
{end_of_verse}
      `.trim()),
    );
    const html = postProcessChordPro(new HtmlDivFormatter().format(song));
    const doc = new DOMParser().parseFromString(html, "text/html");

    expect(song.warnings).toEqual([]);
    expect(doc.querySelectorAll(".verse")).toHaveLength(1);
    const tab = doc.querySelector(".verse > .paragraph.tab .literal");
    expect(tab?.textContent).toBe("e|--0--    3x--|B|--1--|");
    expect(tab?.querySelectorAll("br")).toHaveLength(1);
  });

  it("hides chords of a verse identical to a previous one", () => {
    // Regression: lyrics are rendered as <div class="lyrics">; a stray
    // "span.lyrics" selector once made every section look instrumental and
    // disabled the whole feature.
    const sections = renderSections(`
{start_of_verse}
[A]First line [D]here
[E]Second line [A]too
{end_of_verse}

{start_of_verse}
[A]Third line [D]here
[E]Fourth line [A]too
{end_of_verse}
    `);

    expect(sections).toHaveLength(2);
    expect(sections[0].hidden).toBe(false);
    expect(sections[1].hidden).toBe(true);
    expect(sections[1].forceShown).toEqual([]);
  });

  it("keeps chords visible on instrumental (chords-only) sections", () => {
    const sections = renderSections(`
{start_of_verse}
[A][D][E]
{end_of_verse}

{start_of_verse}
[A][D][E]
{end_of_verse}
    `);

    expect(sections).toHaveLength(2);
    expect(sections.every((s) => !s.hidden)).toBe(true);
  });

  it("force-shows only the changed chord in a near-repeat", () => {
    const sections = renderSections(`
{start_of_verse}
[A]First line [D]here
[E]Second line [A]too
{end_of_verse}

{start_of_verse}
[A]Third line [C]here
[E]Fourth line [A]too
{end_of_verse}
    `);

    expect(sections[1].hidden).toBe(true);
    expect(sections[1].forceShown).toEqual(["C"]);
  });

  it("aligns past an inserted chord instead of shift-mismatching the rest", () => {
    const sections = renderSections(`
{start_of_verse}
[A]First [D]line
[E]Second [A]line
{end_of_verse}

{start_of_verse}
[G]Extra [A]first [D]line
[E]Second [A]line
{end_of_verse}
    `);

    expect(sections[1].hidden).toBe(true);
    expect(sections[1].forceShown).toEqual(["G"]);
  });

  it("aligns past a removed chord", () => {
    const sections = renderSections(`
{start_of_verse}
[A]First [D]line
[E]Second [A]line
{end_of_verse}

{start_of_verse}
[A]First line
[E]Second [A]line
{end_of_verse}
    `);

    expect(sections[1].hidden).toBe(true);
    expect(sections[1].forceShown).toEqual([]);
  });

  it("does not treat a short section with entirely different chords as a repeat", () => {
    // With a flat distance cap, [C G] would count as a "repeat" of [A D]
    const sections = renderSections(`
{start_of_verse}
[A]First [D]line
{end_of_verse}

{start_of_verse}
[C]Other [G]line
{end_of_verse}
    `);

    expect(sections[1].hidden).toBe(false);
    expect(sections[1].forceShown).toEqual([]);
  });

  it("does not treat sections or subsections with a single chord as repeats", () => {
    const sections = renderSections(`
{start_of_verse: Echo}
[Am]Ahoy
{end_of_verse}

{start_of_verse: Recitative}
[Am]A long spoken part
over one chord
{end_of_verse}
    `);
    expect(sections).toHaveLength(2);
    expect(sections[1].hidden).toBe(false);

    const doc = renderDocument(`
{start_of_verse}
[Am]one

[Am]two
{end_of_verse}
    `);
    expect(doc.querySelectorAll(".verse .chord")).not.toHaveLength(0);
    expect(doc.querySelector(".repeated-chords")).toBeNull();
  });

  it("only hides an interlude when its chord progression is an exact match", () => {
    const sections = renderSections(`
{start_of_interlude}
[A]one [D]two [E]three
{end_of_interlude}

{start_of_interlude}
[A]one [D]two [C]three
{end_of_interlude}

{start_of_interlude}
[A]one [D]two [E]three
{end_of_interlude}
    `).filter((section) => section.classes.includes("interlude"));

    expect(sections[1].hidden).toBe(false);
    expect(sections[2].hidden).toBe(true);
  });

  it("keeps sections with several blank lines as one paragraph and matches them", () => {
    const song = (suffix: string) => `
{start_of_verse}
[A]part one ${suffix}

[D]part two ${suffix}

[E]part three ${suffix}
{end_of_verse}
    `;
    const sections = renderSections(song("a") + "\n" + song("b"));

    // Previously only the first blank line survived preparsing, so
    // ChordSheetJS split each verse into several paragraph fragments
    expect(sections).toHaveLength(2);
    expect(sections[0].chords).toEqual(["A", "D", "E"]);
    expect(sections[0].hidden).toBe(false);
    expect(sections[1].hidden).toBe(true);
  });

  it("hides a chord pattern repeated within one section", () => {
    const doc = renderDocument(`
{start_of_chorus}
[A]one [D]two [E]three [A]four

[A]five [D]six [E]seven [A]eight

[A]nine [D]ten [E]eleven [A]twelve
{end_of_chorus}
    `);

    const chordRows = Array.from(doc.querySelectorAll(".chorus .row")).filter(
      (row) => row.querySelector(".chord"),
    );
    expect(chordRows).toHaveLength(3);
    expect(
      chordRows.map((row) => row.classList.contains("repeated-chords")),
    ).toEqual([false, true, true]);
  });

  it("force-shows a changed chord in a repeated subsection", () => {
    const doc = renderDocument(`
{start_of_chorus}
[A]one [D]two [E]three [A]four

[A]five [C]six [E]seven [A]eight

[A]nine [D]ten [E]eleven [A]twelve
{end_of_chorus}
    `);

    const chordRows = Array.from(doc.querySelectorAll(".chorus .row")).filter(
      (row) => row.querySelector(".chord"),
    );
    expect(
      chordRows.map((row) => row.classList.contains("repeated-chords")),
    ).toEqual([false, true, true]);
    expect(
      Array.from(chordRows[1].querySelectorAll(".chord.force-shown")).map(
        (chord) => chord.textContent?.trim(),
      ),
    ).toEqual(["C"]);
  });

  it("treats multiple lyric rows between blank lines as one subsection", () => {
    const doc = renderDocument(`
{start_of_chorus}
[A]first line [D]here
[E]second line [A]here

[A]third line [D]here
[E]fourth line [A]here
{end_of_chorus}
    `);

    const chordRows = Array.from(doc.querySelectorAll(".chorus .row")).filter(
      (row) => row.querySelector(".chord"),
    );
    expect(chordRows).toHaveLength(4);
    expect(
      chordRows.map((row) => row.classList.contains("repeated-chords")),
    ).toEqual([false, false, true, true]);
  });

  it("ignores empty subsections created by consecutive blank lines", () => {
    const doc = renderDocument(`
{start_of_chorus}
[A]one [D]two [E]three



[A]four [D]five [E]six
{end_of_chorus}
    `);

    const chordRows = Array.from(doc.querySelectorAll(".chorus .row")).filter(
      (row) => row.querySelector(".chord"),
    );
    expect(chordRows).toHaveLength(2);
    expect(chordRows[0].classList.contains("repeated-chords")).toBe(false);
    expect(chordRows[1].classList.contains("repeated-chords")).toBe(true);
  });

  it("keeps a repeated chord-only subsection visible", () => {
    const doc = renderDocument(`
{start_of_chorus}
[A][D][E]

[A][D][E]
{end_of_chorus}
    `);

    const chordRows = Array.from(doc.querySelectorAll(".chorus .row")).filter(
      (row) => row.querySelector(".chord"),
    );
    expect(chordRows).toHaveLength(2);
    expect(
      chordRows.every((row) => !row.classList.contains("repeated-chords")),
    ).toBe(true);
  });

  it("prioritizes a complete section match over subsection changes", () => {
    const chorus = (suffix: string) => `
{start_of_chorus}
[A]one ${suffix} [D]two [E]three [A]four

[A]five ${suffix} [C]six [E]seven [A]eight

[A]nine ${suffix} [D]ten [E]eleven [A]twelve
{end_of_chorus}
    `;
    const sections = renderSections(chorus("first") + chorus("second"));

    expect(sections).toHaveLength(2);
    expect(sections[1].hidden).toBe(true);
    expect(sections[1].forceShown).toEqual([]);
  });

  it("uses whole-section alignment for a near-repeat before checking subsections", () => {
    const sections = renderSections(`
{start_of_chorus}
[A]one [D]two [E]three [A]four

[A]five [C]six [E]seven [A]eight
{end_of_chorus}

{start_of_chorus}
[A]nine [D]ten [E]eleven [A]twelve

[A]thirteen [G]fourteen [E]fifteen [A]sixteen
{end_of_chorus}
    `);

    expect(sections).toHaveLength(2);
    expect(sections[1].hidden).toBe(true);
    expect(sections[1].forceShown).toEqual(["G"]);
  });

  it("matches labeled and unlabeled sections in either order", () => {
    const labeledFirst = renderSections(`
{start_of_verse: V1}
[A]First [D]line [E]here
{end_of_verse}

{start_of_verse}
[A]Second [D]line [E]here
{end_of_verse}
    `);
    expect(labeledFirst[1].hidden).toBe(true);

    const unlabeledFirst = renderSections(`
{start_of_verse}
[A]First [D]line [E]here
{end_of_verse}

{start_of_verse: V1}
[A]Second [D]line [E]here
{end_of_verse}
    `);
    expect(unlabeledFirst[1].hidden).toBe(true);
  });

  it("hides chords in the expanded copy of a chorus recall", () => {
    const sections = renderSections(`
{start_of_chorus}
[A]Chorus line [D]la
[E]Second line [A]la
{end_of_chorus}

{start_of_verse}
[C]Verse line [G]here
{end_of_verse}

{chorus}
    `);

    const expanded = sections.find((s) =>
      s.classes.includes("expanded-section"),
    );
    expect(expanded).toBeDefined();
    expect(expanded?.hidden).toBe(true);
  });

  it("does not match sections across different section types", () => {
    const sections = renderSections(`
{start_of_chorus}
[A]Chorus line [D]la
[E]Third line [A]la
{end_of_chorus}

{start_of_verse}
[A]Verse line [D]la
[E]Fourth line [A]la
{end_of_verse}
    `);

    expect(sections[1].hidden).toBe(false);
  });

  it("matches a verse against any earlier verse, not just the previous one", () => {
    const sections = renderSections(`
{start_of_verse}
[A]one [D]two
[E]three [A]four
{end_of_verse}

{start_of_verse}
[C]other [G]chords
[C]entirely [G]different
{end_of_verse}

{start_of_verse}
[A]five [D]six
[E]seven [A]eight
{end_of_verse}
    `);

    expect(sections[1].hidden).toBe(false);
    expect(sections[2].hidden).toBe(true);
    expect(sections[2].forceShown).toEqual([]);
  });
});

describe("compareChordLists", () => {
  it("reports identical lists as an exact match", () => {
    expect(compareChordLists(["A", "D", "E"], ["A", "D", "E"])).toEqual({
      matches: [true, true, true],
      distance: 0,
    });
  });

  it("counts a substitution and flags only the substituted chord", () => {
    expect(compareChordLists(["A", "D", "E"], ["A", "C", "E"])).toEqual({
      matches: [true, false, true],
      distance: 1,
    });
  });

  it("aligns around an insertion into the current chords", () => {
    expect(
      compareChordLists(["A", "D", "E", "A"], ["G", "A", "D", "E", "A"]),
    ).toEqual({
      matches: [false, true, true, true, true],
      distance: 1,
    });
  });

  it("aligns around a deletion from the pattern", () => {
    expect(compareChordLists(["A", "D", "E", "A"], ["A", "E", "A"])).toEqual({
      matches: [true, true, true],
      distance: 1,
    });
  });

  it("handles empty inputs", () => {
    expect(compareChordLists([], [])).toEqual({ matches: [], distance: 0 });
    expect(compareChordLists([], ["A", "D"])).toEqual({
      matches: [false, false],
      distance: 2,
    });
    expect(compareChordLists(["A", "D"], [])).toEqual({
      matches: [],
      distance: 2,
    });
  });
});
