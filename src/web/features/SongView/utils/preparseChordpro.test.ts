import { describe, it, expect } from "vitest";
import { preparseDirectives } from "./preparseChordpro";

describe("preparseChordpro Directives", () => {
  it("reports tabs nested within another tab instead of attempting to render them", () => {
    const result = preparseDirectives(`
{start_of_verse}
{start_of_tab}
E|-797
{start_of_tab}
B|-777
{end_of_tab}
{end_of_tab}
{end_of_verse}
    `.trim());

    expect(result).toContain(
      "{comment: Error: Tabs cannot be nested inside another tab.}",
    );
    expect(result).not.toContain("E|-797");
  });

  describe("interludes", () => {
    it("keep old ones together, with a warning about their time signature", () => {
      expect(
        preparseDirectives(
          "{start_of_interlude 6/8: I1}\n[C]d du du du du du\n{end_of_interlude}",
        ),
      ).toBe(
        [
          "{start_of_interlude}",
          "{comment: %section_title: I1%}",
          "[C]d du du du du du",
          '{comment: Warning: "6/8" belongs to start_of_strumming, not to the interlude.}',
          "{end_of_interlude}",
        ].join("\n"),
      );
    });

    it.each(["[C]Hop hop", "[C]du du", "[C] - [G]", "𝄆 [C][G] 𝄇 (2x)"])("may contain %s", (line) => {
      const result = preparseDirectives(`{start_of_interlude}\n${line}\n{end_of_interlude}`);
      expect(result).not.toContain("Warning");
      expect(result).toContain(`\n${line}\n`);
    });
  });

  describe("strumming blocks", () => {
    const block = "{start_of_strumming 4/4}\n[C]d du -u du\n{end_of_strumming}";
    const marked = "{comment: %strumming_start: 4/4%}\n[C]d du -u du\n{comment: %strumming_end%}";
    const warnings = (source: string) =>
      Array.from(preparseDirectives(source).matchAll(/Warning: ([^}]*)\}/g), (match) => match[1]);

    it("get a section of their own outside any other", () => {
      expect(preparseDirectives(`${block}\n\n{start_of_verse}\nA\n{end_of_verse}`)).toBe(
        `{start_of_strumming}\n${marked}\n{end_of_strumming}\n{start_of_verse}\nA\n{end_of_verse}`,
      );
    });

    it.each(["verse", "chorus", "bridge", "interlude"])("stay inside a %s", (type) => {
      const result = preparseDirectives(`{start_of_${type}}\n${block}\n[G]\n{end_of_${type}}`);
      expect(result.replace(/\{comment: %section_title.*\n/, "")).toBe(
        `{start_of_${type}}\n${marked}\n[G]\n{end_of_${type}}`,
      );
    });

    it("are recalled with their section", () => {
      const result = preparseDirectives(
        `{start_of_chorus: R}\n${block}\nA\n{end_of_chorus}\nB\n{chorus: R}`,
      );
      expect(result.split(marked)).toHaveLength(3);
    });

    it("count as one line, which variants replace as a whole", () => {
      const recall = (variant: string, content: string) =>
        preparseDirectives(
          `{start_of_chorus}\n${content}\n{end_of_chorus}\nB\n{start_of_variant: ${variant}}\nNew\n{end_of_variant}\n{chorus}`,
        ).split("%expanded_section%}")[1].split("{end_of_chorus}")[0];
      expect(recall("replace_last_line", `A\n${block}`)).toContain("\nA\nNew\n");
      expect(recall("replace_last_line", `${block}\nA`)).toContain(`${marked}\nNew\n`);
      expect(recall("replace_first_line", `${block}\nA`)).toContain("\nNew\nA\n");
      expect(recall("append_content", `A\n${block}`)).toContain(`${marked}\nNew\n`);
      expect(recall("prepend_content", `${block}\nA`)).toContain(`New\n${marked}\nA`);
    });

    it("appear in the shorthand of a section without anything else, if they have one line", () => {
      const shorthand = (content: string) =>
        preparseDirectives(`{start_of_verse}\n${content}\n{end_of_verse}\nB\n{verse}`)
          .split("%shorthand_section%}")[1];
      expect(shorthand(block)).toContain("d du -u du");
      expect(shorthand("{start_of_strumming}\nd d\nu u\n{end_of_strumming}")).not.toContain("d d");
    });

    it("end at the next section or recall if they are not closed", () => {
      const closing = ["Strumming was not closed. Closing it automatically."];
      for (const rest of ["{end_of_verse}", "{start_of_chorus}\nA\n{end_of_chorus}"]) {
        const source = `{start_of_verse}\n{start_of_strumming}\nd d\n${rest}`;
        expect(warnings(source)).toEqual(expect.arrayContaining(closing));
        expect(preparseDirectives(source)).toContain("d d\n{comment: %strumming_end%}");
      }
      expect(preparseDirectives("{start_of_strumming}\nd d")).toContain("%strumming_end%");
      expect(warnings("{start_of_strumming}\nd d\n{chorus: R}")).toEqual(closing);
    });

    it("warn about what is wrong in them, but only in the editor", () => {
      const source = "{start_of_strumming 4: Riff}\nHop hop\n{end_of_strumming}";
      expect(warnings(source)).toEqual([
        'Invalid time signature "4" (expected e.g. 4/4).',
        "Strumming cannot have a label. Put it in an interlude with that label.",
        "Strumming may contain only strokes (d u w m x - D U W M X), chords, bar lines, repeat signs and comments. (Hop hop)",
      ]);
      expect(warnings("{start_of_strumming 3/4}\nd du\n{end_of_strumming}")).toEqual([
        "Measure 1 has 2 beats instead of 3. (d du)",
      ]);
      expect(
        preparseDirectives(source, undefined, undefined, undefined, { showEditorWarnings: false }),
      ).not.toContain("Warning");
    });

    it("cannot break a section from inside a variant, or with a stray end", () => {
      const source = `{start_of_chorus}\nA\n{end_of_chorus}\nB\n{start_of_variant: append_content}\n${block}\n{end_of_variant}\n{chorus}`;
      expect(warnings(source)).toEqual(["A variant cannot contain strumming."]);
      expect(preparseDirectives(source)).not.toContain("_of_strumming");
      expect(preparseDirectives("{start_of_verse}\n{end_of_strumming}\nA\n{end_of_verse}"))
        .not.toContain("{end_of_strumming}");
    });
  });

  describe("should correctly store and recall", () => {
    it("a basic verse with both expanded and shorthand formats", () => {
      const input = `
{start_of_verse}
[C]This is the verse
[G]It is very nice
{end_of_verse}

Interlude

{verse}
    `.trim();

      const expected = `
{start_of_verse}
[C]This is the verse
[G]It is very nice
{end_of_verse}
Interlude
{start_of_verse}
{comment: %expanded_section%}
[C]This is the verse
[G]It is very nice
{end_of_verse}
{start_of_verse}
{comment: %shorthand_section%}
{comment: %section_title: V%}
{end_of_verse}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
    it("a labelled verse with both expanded and shorthand formats", () => {
      const input = `
{start_of_verse: V1}
[C]This is the verse
[G]It is very nice
{end_of_verse}

Interlude

{verse: V1}
    `.trim();

      const expected = `
{start_of_verse}
{comment: %section_title: V1%}
[C]This is the verse
[G]It is very nice
{end_of_verse}
Interlude
{start_of_verse}
{comment: %expanded_section%}
{comment: %section_title: V1%}
[C]This is the verse
[G]It is very nice
{end_of_verse}
{start_of_verse}
{comment: %shorthand_section%}
{comment: %section_title: V1%}
{end_of_verse}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
    it("a basic bridge with both expanded and shorthand formats", () => {
      const input = `
{start_of_bridge}
[C]This is the bridge
[G]It is very nice
{end_of_bridge}

Interlude

{bridge}
    `.trim();

      const expected = `
{start_of_bridge}
{comment: %section_title: B%}
[C]This is the bridge
[G]It is very nice
{end_of_bridge}
Interlude
{start_of_bridge}
{comment: %expanded_section%}
{comment: %section_title: B%}
[C]This is the bridge
[G]It is very nice
{end_of_bridge}
{start_of_bridge}
{comment: %shorthand_section%}
{comment: %section_title: B%}
{end_of_bridge}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
    it("a labelled bridge with both expanded and shorthand formats", () => {
      const input = `
{start_of_bridge: B1}
[C]This is the bridge
[G]It is very nice
{end_of_bridge}

Interlude

{bridge: B1}
    `.trim();

      const expected = `
{start_of_bridge}
{comment: %section_title: B1%}
[C]This is the bridge
[G]It is very nice
{end_of_bridge}
Interlude
{start_of_bridge}
{comment: %expanded_section%}
{comment: %section_title: B1%}
[C]This is the bridge
[G]It is very nice
{end_of_bridge}
{start_of_bridge}
{comment: %shorthand_section%}
{comment: %section_title: B1%}
{end_of_bridge}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
    it("a basic interlude with both expanded and shorthand formats", () => {
      const input = `
{start_of_interlude}
[C][G][Ami][F]
{end_of_interlude}

Some other line

{interlude}
    `.trim();

      const expected = `
{start_of_interlude}
{comment: %section_title: I%}
[C][G][Ami][F]
{end_of_interlude}
Some other line
{start_of_interlude}
{comment: %expanded_section%}
{comment: %section_title: I%}
[C][G][Ami][F]
{end_of_interlude}
{start_of_interlude}
{comment: %shorthand_section%}
{comment: %section_title: I%}
{end_of_interlude}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
    it("a labelled interlude with both expanded and shorthand formats", () => {
      const input = `
{start_of_interlude: I2}
[C][G][Ami][F]
{end_of_interlude}

Some other line

{interlude: I2}
    `.trim();

      const expected = `
{start_of_interlude}
{comment: %section_title: I2%}
[C][G][Ami][F]
{end_of_interlude}
Some other line
{start_of_interlude}
{comment: %expanded_section%}
{comment: %section_title: I2%}
[C][G][Ami][F]
{end_of_interlude}
{start_of_interlude}
{comment: %shorthand_section%}
{comment: %section_title: I2%}
{end_of_interlude}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
    it("a basic chorus with both expanded and shorthand formats", () => {
      const input = `
{start_of_chorus}
[C]This is the chorus
[G]It is very nice
{end_of_chorus}

Interlude

{chorus}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: R%}
[C]This is the chorus
[G]It is very nice
{end_of_chorus}
Interlude
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R%}
[C]This is the chorus
[G]It is very nice
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R%}
{end_of_chorus}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
    it("a labelled chorus with both expanded and shorthand formats", () => {
      const input = `
{start_of_chorus: R1}
[C]This is the chorus
[G]It is very nice
{end_of_chorus}

Interlude

{chorus: R1}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: R1%}
[C]This is the chorus
[G]It is very nice
{end_of_chorus}
Interlude
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
[C]This is the chorus
[G]It is very nice
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
{end_of_chorus}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
  });
  describe("should gracefully", () => {
    it("leave parts without a section label as they are", () => {
      const input = `
[C]Part without a section[D]
{start_of_verse}
[C]Verse 1
{end_of_verse}
    `.trim();

      const expected = `
[C]Part without a section[D]
{start_of_verse}
[C]Verse 1
{end_of_verse}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
    it("degrade on an undefined section recall instead of throwing or deleting lyrics", () => {
      const input = `
{start_of_verse}
[C]Verse 1
{end_of_verse}
{chorus: R1}
    `.trim();

      const expected = `
{start_of_verse}
[C]Verse 1
{end_of_verse}
{comment: Error: Recalled part "chorus" not found. No previous section recorded.}
{chorus: R1}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
    it("comment on erroneous recalls from within sections", () => {
      const input = `
{start_of_chorus}
[G] Chorus [D]
{end_of_chorus}
{start_of_verse}
[C]Verse 1
{chorus}
{end_of_verse}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: R%}
[G] Chorus [D]
{end_of_chorus}
{start_of_verse}
[C]Verse 1
{comment: Error: Cannot recall from within a section.}
{end_of_verse}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
    it("warns and recovers when a section starts before the previous one ends", () => {
      const input = `
{start_of_verse}
[G]First verse line
{start_of_verse}
[C]Second verse line
{end_of_verse}
      `.trim();

      const expected = `
{start_of_verse}
[G]First verse line
{comment: Warning: Section "verse" was started before "verse" was closed. Closing "verse" automatically.}
{end_of_verse}
{start_of_verse}
[C]Second verse line
{end_of_verse}
      `.trim();

      expect(preparseDirectives(input)).toBe(expected);
    });
    it("preserve an unclosed section at the end of the song", () => {
      const input = `
{start_of_verse}
[C]Verse line
    `.trim();

      const expected = `
{start_of_verse}
[C]Verse line
{comment: Warning: Unclosed section at the end of the song.}
{end_of_verse}
    `.trim();

      expect(preparseDirectives(input)).toBe(expected);
    });

    it("preserve the label of an unclosed section at the end of the song", () => {
      const input = `
{start_of_verse: V1}
[C]Verse line
    `.trim();

      const expected = `
{start_of_verse}
{comment: %section_title: V1%}
[C]Verse line
{comment: Warning: Unclosed section at the end of the song.}
{end_of_verse}
    `.trim();

      expect(preparseDirectives(input)).toBe(expected);
    });

    it("preserve unapplied variant content at the end of the song", () => {
      const input = `
{start_of_chorus}
Line 1
{end_of_chorus}

{start_of_variant: replace_last_line}
Important words
{end_of_variant}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: R%}
Line 1
{end_of_chorus}
{comment: Warning: Unapplied variant contents found at the end of the song.}
Important words
    `.trim();

      expect(preparseDirectives(input)).toBe(expected);
    });

    it("fall back to the last defined section when a recalled key is missing", () => {
      const input = `
{start_of_chorus: R1}
Chorus line
{end_of_chorus}

{chorus: R9}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: R1%}
Chorus line
{end_of_chorus}
{comment: Warning: Recalled part "R9" not found. Using "R1" instead.}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
Chorus line
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
{end_of_chorus}
    `.trim();

      expect(preparseDirectives(input)).toBe(expected);
    });

    it("name unlabelled sections in the fallback warning, not by their internal key", () => {
      expect(
        preparseDirectives("{start_of_verse: V1}\nA\n{end_of_verse}\n{verse}"),
      ).toContain(
        '{comment: Warning: Recalled part "unlabelled verse" not found. Using "V1" instead.}',
      );
      expect(
        preparseDirectives("{start_of_verse}\nA\n{end_of_verse}\n{verse: V9}"),
      ).toContain(
        '{comment: Warning: Recalled part "V9" not found. Using "unlabelled verse" instead.}',
      );
    });

    describe("outside the editor", () => {
      const readerView = (input: string) =>
        preparseDirectives(input, undefined, undefined, undefined, {
          showEditorWarnings: false,
        });

      it("hide warnings about problems that were fixed automatically", () => {
        expect(
          readerView(
            "{start_of_verse}\nA\n{start_of_verse}\nB\n{end_of_verse}",
          ),
        ).toBe(
          "{start_of_verse}\nA\n{end_of_verse}\n{start_of_verse}\nB\n{end_of_verse}",
        );
        expect(readerView("{start_of_verse}\nA")).toBe(
          "{start_of_verse}\nA\n{end_of_verse}",
        );
        expect(
          readerView(
            "{start_of_chorus: R1}\nA\n{end_of_chorus}\n{chorus: R9}",
          ),
        ).not.toContain("Warning");
      });

      it("hide strumming warnings", () => {
        const result = readerView(
          "{start_of_interlude 4/4}\n[C]d du\n{end_of_interlude}",
        );
        expect(result).not.toContain("Warning");
        expect(result).toContain("[C]d du");
      });

      it("keep warnings that explain text shown raw", () => {
        expect(
          readerView(
            "{start_of_chorus}\nA\n{end_of_chorus}\n{start_of_variant: replace_last_line}\nB\n{end_of_variant}",
          ),
        ).toContain(
          "{comment: Warning: Unapplied variant contents found at the end of the song.}",
        );
      });
    });

    it("throw when directive config arrays have different lengths", () => {
      expect(() => preparseDirectives("", ["verse"], [], [])).toThrow();
    });

    it("degrade on an invalid variant type without losing variant text", () => {
      const input = `
{start_of_chorus}
Line 1
{end_of_chorus}

{start_of_variant: absolute_garbage}
Lost lyrics that are very important
{end_of_variant}
{chorus}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: R%}
Line 1
{end_of_chorus}
{comment: Invalid variant type: absolute_garbage}
{comment: Warning: Lost variant contents applied here.}
Lost lyrics that are very important
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R%}
Line 1
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R%}
{end_of_chorus}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
  });
  describe("should replace blank lines inside sections", () => {
    // ChordSheetJS splits paragraphs on blank lines, so any blank line that
    // survives preparsing fragments the section into several paragraphs
    it("even when there is more than one", () => {
      const input = `
{start_of_verse}
[A]part one

[D]part two

[E]part three
{end_of_verse}
    `.trim();

      const expected = `
{start_of_verse}
[A]part one
{comment: %empty_line%}
[D]part two
{comment: %empty_line%}
[E]part three
{end_of_verse}
    `.trim();

      expect(preparseDirectives(input)).toBe(expected);
    });

    it("even when they are consecutive", () => {
      const input = `
{start_of_verse}
[A]part one


[D]part two
{end_of_verse}
    `.trim();

      const expected = `
{start_of_verse}
[A]part one
{comment: %empty_line%}
{comment: %empty_line%}
[D]part two
{end_of_verse}
    `.trim();

      expect(preparseDirectives(input)).toBe(expected);
    });
  });

  it("should condense consecutive identical recalls into a multiplier", () => {
    const input = `
{start_of_chorus: R1}
A great chorus
{end_of_chorus}

Interlude

{chorus: R1}
{chorus: R1}
{chorus: R1}
    `.trim();

    const expected = `
{start_of_chorus}
{comment: %section_title: R1%}
A great chorus
{end_of_chorus}
Interlude
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: (3x) R1%}
A great chorus
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: (3x) R1%}
{end_of_chorus}
    `.trim();

    const result = preparseDirectives(input);
    expect(result).toBe(expected);
  });

  it("should condense consecutive identical recalls separated by blank lines", () => {
    const input = `
{start_of_chorus: R1}
A great chorus
{end_of_chorus}

Interlude

{chorus: R1}

{chorus: R1}
    `.trim();

    const expected = `
{start_of_chorus}
{comment: %section_title: R1%}
A great chorus
{end_of_chorus}
Interlude
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: (2x) R1%}
A great chorus
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: (2x) R1%}
{end_of_chorus}
    `.trim();

    expect(preparseDirectives(input)).toBe(expected);
  });

  // Regression: recalls directly below the definition used to emit separate
  // recall blocks; when shown expanded, the "(Nx)" multiplier got lost there
  // and all repetitions but one silently disappeared. They now condense into
  // the definition's own title.
  it("should condense recalls directly below the definition into its title", () => {
    const input = `
{start_of_chorus: R1}
[Dm]Lajlalalajlalalalaj…
{end_of_chorus}

{chorus: R1}

{chorus: R1}
    `.trim();

    const expected = `
{start_of_chorus}
{comment: %section_title: (3x) R1%}
[Dm]Lajlalalajlalalalaj…
{end_of_chorus}
    `.trim();

    expect(preparseDirectives(input)).toBe(expected);
  });

  it("should condense recalls directly below an unlabelled definition", () => {
    const input = `
{start_of_verse}
Only line
{end_of_verse}

{verse}
{verse}
    `.trim();

    const expected = `
{start_of_verse}
{comment: %section_title: (3x) %}
Only line
{end_of_verse}
    `.trim();

    expect(preparseDirectives(input)).toBe(expected);
  });

  it("should not leak the definition's multiplier into later recalls", () => {
    const input = `
{start_of_chorus: R1}
A great chorus
{end_of_chorus}

{chorus: R1}

Interlude

{chorus: R1}
    `.trim();

    const expected = `
{start_of_chorus}
{comment: %section_title: (2x) R1%}
A great chorus
{end_of_chorus}
Interlude
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
A great chorus
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
{end_of_chorus}
    `.trim();

    expect(preparseDirectives(input)).toBe(expected);
  });

  it("should not condense a recall of a different key into the definition", () => {
    const input = `
{start_of_chorus: R1}
First chorus
{end_of_chorus}

{start_of_chorus: R2}
Second chorus
{end_of_chorus}

{chorus: R1}
    `.trim();

    const expected = `
{start_of_chorus}
{comment: %section_title: R1%}
First chorus
{end_of_chorus}
{start_of_chorus}
{comment: %section_title: R2%}
Second chorus
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
First chorus
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
{end_of_chorus}
    `.trim();

    expect(preparseDirectives(input)).toBe(expected);
  });

  it("should not condense consecutive recalls with different keys", () => {
    const input = `
{start_of_chorus: R1}
First chorus
{end_of_chorus}

{start_of_chorus: R2}
Second chorus
{end_of_chorus}

{chorus: R1}
{chorus: R2}
    `.trim();

    const expected = `
{start_of_chorus}
{comment: %section_title: R1%}
First chorus
{end_of_chorus}
{start_of_chorus}
{comment: %section_title: R2%}
Second chorus
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
First chorus
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R2%}
Second chorus
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R2%}
{end_of_chorus}
    `.trim();

    expect(preparseDirectives(input)).toBe(expected);
  });

  it("should include the lyric line in the shorthand of a single-line unlabelled section", () => {
    const input = `
{start_of_verse}
Only line
{end_of_verse}

Interlude

{verse}
    `.trim();

    const expected = `
{start_of_verse}
Only line
{end_of_verse}
Interlude
{start_of_verse}
{comment: %expanded_section%}
Only line
{end_of_verse}
{start_of_verse}
{comment: %shorthand_section%}
{comment: %section_title: V%}
Only line
{end_of_verse}
    `.trim();

    expect(preparseDirectives(input)).toBe(expected);
  });

  // --- COMPREHENSIVE VARIANT TESTS ---

  describe("should leave lines out with an empty variant", () => {
    const song = (variant: string) =>
      preparseDirectives(
        `{start_of_chorus}\nA\nB\n\nC\n{end_of_chorus}\n{start_of_variant: ${variant}}\n{end_of_variant}\n{chorus}`,
      )
        .split("{end_of_chorus}")
        .slice(1, 3)
        .map((part) =>
          part.split("\n").filter((line) => line && !line.startsWith("{")),
        );

    it.each([
      ["replace_last_line", ["A", "B"], ["...B"]],
      ["replace_last_n_lines: 3", ["A"], ["...A"]],
      ["replace_first_line", ["B", "C"], ["B..."]],
      ["replace_last_n_lines: 9", [], []],
      ["append_content", ["A", "B", "C"], []],
    ])("%s", (variant, expanded, shorthand) => {
      expect(song(variant)).toEqual([expanded, shorthand]);
    });
  });

  describe("should correctly apply variant", () => {
    it("prepend_content", () => {
      const input = `
{start_of_chorus: R1}
Line 1
{end_of_chorus}

{start_of_variant: prepend_content}
Pre Line
{end_of_variant}
{chorus: R1}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: R1%}
Line 1
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
Pre Line
Line 1
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
Pre Line...
Line 1
{end_of_chorus}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });

    it("replace_first_line", () => {
      const input = `
{start_of_chorus: R1}
Line 1
Line 2
{end_of_chorus}

{start_of_variant: replace_first_line}
New Line 1
{end_of_variant}
{chorus: R1}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: R1%}
Line 1
Line 2
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
New Line 1
Line 2
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
New Line 1...
{end_of_chorus}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });

    it("append_content", () => {
      const input = `
{start_of_chorus: R1}
Line 1
{end_of_chorus}

{start_of_variant: append_content}
Extra Line
{end_of_variant}
{chorus: R1}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: R1%}
Line 1
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
Line 1
Extra Line
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
+ Extra Line
{end_of_chorus}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });

    it("replace_last_line", () => {
      const input = `
{start_of_chorus: R1}
Line 1
Line 2
{end_of_chorus}

{start_of_variant: replace_last_line}
Variant Line
{end_of_variant}
{chorus: R1}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: R1%}
Line 1
Line 2
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
Line 1
Variant Line
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
...Variant Line
{end_of_chorus}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });

    it("dynamic replace_last_n_lines", () => {
      const input = `
{start_of_chorus: R1}
Line 1
Line 2
Line 3
Line 4
{end_of_chorus}

{start_of_variant: replace_last_n_lines: 2}
Variant Line A
Variant Line B
{end_of_variant}
{chorus: R1}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: R1%}
Line 1
Line 2
Line 3
Line 4
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
Line 1
Line 2
Variant Line A
Variant Line B
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
...Variant Line A
Variant Line B
{end_of_chorus}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
  });
  describe("should handle complex cases", () => {
    it("Zdeněk Piškula: Balič Novodobý", () => {
      const input = `
{start_of_chorus: R1}
[F]Ratatatatatadau
[Ami]Ratatatatýdydau
[Dmi]Ratatatatádadapau
[B]Ratatatapapadapau
{end_of_chorus}

{start_of_verse}
[F]Každý ráno, hned jak vstanu,
[A]rozešlu selfie v županu,
[Dmi]a pak čekám lajků stovky,
[B]u svý nový profilovky.
{end_of_verse}

{start_of_verse}
[F]Se svou image alfa samce,
[A]balím buchty na seznamce,
[Dmi]nevadí mi když se mračí,
[B]pošlou smajlík, a to stačí.
{end_of_verse}

{start_of_verse}
[F]Z posilovny, v cuku letu,
[A]fotku mou máš na snapchatu,
[Dmi]z instagramu moje krásky,
[B]rozdávaj mi lajky z lásky.
{end_of_verse}

{start_of_bridge}
[F]Nosit slečnám [Ami]kytky,
to se [B]dneska neno[Bmi]sí,
a [Bmi]v tramvaji je pouštím sednout,
[C]jen když poprosí...
{end_of_bridge}

{start_of_chorus: R2}
No tak..[F]. ať se na mě klidně zlobí,
[Ami]gentlemani ze záhrobí,
[Dmi]všechny slečny, berou mdloby,
[B]je tu balič novodobý,
{end_of_chorus}

{start_of_verse}
[F]Vaše lajky zeď mou zdobí,
[A]sbírám si je do zásoby,
[Dmi]jistě na vás zapůsobí,
[B]tenhle balič novodobý,
{end_of_verse}

{chorus: R1}

{start_of_verse}
[F]Dnešní lásce pubertální,
[A]něžnost stačí virtuální,
[Dmi]na co dívce hladit ruku,
[B]stačí šťouchat na facebooku.
{end_of_verse}

{start_of_verse}
[F]Co maj holky nejvíc rády,
[A]číst můj twitter, moje rady,
[Dmi]budu rád když lajkneš kotě,
[B]mý statusy o životě.
{end_of_verse}

{start_of_verse}
[F]Holky se se mnou randit bojí,
[A]když jsme venku, tak řeč stojí,
[Dmi]nevím jakou říct otázku,
[B]všechno o ní už vím z asku.
{end_of_verse}

{start_of_bridge}
[F]Že tě rád mám,[Ami]snad už víš,
to se [B]dneska neno[Bmi]sí,
a [Bmi]v tramvaji je pouštím sednout,
[C]když můžem dál jen, chatovat
{end_of_bridge}

{chorus: R1}
{chorus: R2}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: R1%}
[F]Ratatatatatadau
[Ami]Ratatatatýdydau
[Dmi]Ratatatatádadapau
[B]Ratatatapapadapau
{end_of_chorus}
{start_of_verse}
[F]Každý ráno, hned jak vstanu,
[A]rozešlu selfie v županu,
[Dmi]a pak čekám lajků stovky,
[B]u svý nový profilovky.
{end_of_verse}
{start_of_verse}
[F]Se svou image alfa samce,
[A]balím buchty na seznamce,
[Dmi]nevadí mi když se mračí,
[B]pošlou smajlík, a to stačí.
{end_of_verse}
{start_of_verse}
[F]Z posilovny, v cuku letu,
[A]fotku mou máš na snapchatu,
[Dmi]z instagramu moje krásky,
[B]rozdávaj mi lajky z lásky.
{end_of_verse}
{start_of_bridge}
{comment: %section_title: B%}
[F]Nosit slečnám [Ami]kytky,
to se [B]dneska neno[Bmi]sí,
a [Bmi]v tramvaji je pouštím sednout,
[C]jen když poprosí...
{end_of_bridge}
{start_of_chorus}
{comment: %section_title: R2%}
No tak..[F]. ať se na mě klidně zlobí,
[Ami]gentlemani ze záhrobí,
[Dmi]všechny slečny, berou mdloby,
[B]je tu balič novodobý,
{end_of_chorus}
{start_of_verse}
[F]Vaše lajky zeď mou zdobí,
[A]sbírám si je do zásoby,
[Dmi]jistě na vás zapůsobí,
[B]tenhle balič novodobý,
{end_of_verse}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
[F]Ratatatatatadau
[Ami]Ratatatatýdydau
[Dmi]Ratatatatádadapau
[B]Ratatatapapadapau
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
{end_of_chorus}
{start_of_verse}
[F]Dnešní lásce pubertální,
[A]něžnost stačí virtuální,
[Dmi]na co dívce hladit ruku,
[B]stačí šťouchat na facebooku.
{end_of_verse}
{start_of_verse}
[F]Co maj holky nejvíc rády,
[A]číst můj twitter, moje rady,
[Dmi]budu rád když lajkneš kotě,
[B]mý statusy o životě.
{end_of_verse}
{start_of_verse}
[F]Holky se se mnou randit bojí,
[A]když jsme venku, tak řeč stojí,
[Dmi]nevím jakou říct otázku,
[B]všechno o ní už vím z asku.
{end_of_verse}
{start_of_bridge}
{comment: %section_title: B%}
[F]Že tě rád mám,[Ami]snad už víš,
to se [B]dneska neno[Bmi]sí,
a [Bmi]v tramvaji je pouštím sednout,
[C]když můžem dál jen, chatovat
{end_of_bridge}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
[F]Ratatatatatadau
[Ami]Ratatatatýdydau
[Dmi]Ratatatatádadapau
[B]Ratatatapapadapau
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R2%}
No tak..[F]. ať se na mě klidně zlobí,
[Ami]gentlemani ze záhrobí,
[Dmi]všechny slečny, berou mdloby,
[B]je tu balič novodobý,
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R2%}
{end_of_chorus}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
    it("K'naan: Wavin' flag", () => {
      const input = `
{start_of_chorus: Ooo}
𝄆 [C]oooo,[F]ooo,[Am]ooooo[G] 𝄇
{end_of_chorus}

{start_of_verse}
[C]Give me freedom, [F]give me fire
[Am]give me reason, [G]take me higher
[C]see the champions, [F]take the field now
[Am]unify us, [G]make us feel proud.
{end_of_verse}

{start_of_verse}
[C]En las calles, [F]muchas manos,
[Am]levantadas [G]celebrando,
[C]una fiesta [F]sin descanso,
[Am]los paìses [G]como hermanos
{end_of_verse}

{start_of_bridge: Pre-chorus}
[C]Canta y une tu [F]voz,
grita fu[Am]erte que te escuche el [G]sol,
el part[C]ido ya va a comenz[F]ar,
todos j[Am]untos vamos a gan[G]ar
{end_of_bridge}

{start_of_chorus: ES}
Unidos [C]seremos grandes, [F]seremos fuertes
s[Am]omos un pueblo [G]bandera de libert[C]ad,
que viene y que [F]va que viene y que [Am]va,
que viene y que [G]va que viene y que [C]va
{end_of_chorus}

{start_of_chorus: EN}
[C]When I get older, [F]I will be stronger!
[Am]they'll call me freedom,
[G]just like the waving fl[C]ag!
𝄆 Now wave your [F]flag now wave your f[Am]lag
now wave your [G]flag now wave your [C]flag 𝄇
{end_of_chorus}

{chorus: Ooo}

{start_of_verse}
[C]Da nos vida, [F]danos fuego,
[Am]que nos lleve [G]a lo alto,
[C]campeones [F]o vencidos,
[Am]pero unidos [G]a intentarlo,
{end_of_verse}

{start_of_verse}
[C]In the streets our [F]hands are liftin',
[Am]as we lose our [G]inhibitions
[C]celebration [F]is around us,
[Am]every nation [G]all around us!
{end_of_verse}

{start_of_bridge: Pre-chorus}
[C]Singing forever [F]young,
singing s[Am]ongs underneath the [G]sun!
let's rej[C]oice the beautiful [F]game
and tog[Am]ether at the end of the [G]day
we all say
{end_of_bridge}

{chorus: ES}
{chorus: EN}

{chorus: Ooo}
    `.trim();

      const expected = `
{start_of_chorus}
{comment: %section_title: Ooo%}
𝄆 [C]oooo,[F]ooo,[Am]ooooo[G] 𝄇
{end_of_chorus}
{start_of_verse}
[C]Give me freedom, [F]give me fire
[Am]give me reason, [G]take me higher
[C]see the champions, [F]take the field now
[Am]unify us, [G]make us feel proud.
{end_of_verse}
{start_of_verse}
[C]En las calles, [F]muchas manos,
[Am]levantadas [G]celebrando,
[C]una fiesta [F]sin descanso,
[Am]los paìses [G]como hermanos
{end_of_verse}
{start_of_bridge}
{comment: %section_title: Pre-chorus%}
[C]Canta y une tu [F]voz,
grita fu[Am]erte que te escuche el [G]sol,
el part[C]ido ya va a comenz[F]ar,
todos j[Am]untos vamos a gan[G]ar
{end_of_bridge}
{start_of_chorus}
{comment: %section_title: ES%}
Unidos [C]seremos grandes, [F]seremos fuertes
s[Am]omos un pueblo [G]bandera de libert[C]ad,
que viene y que [F]va que viene y que [Am]va,
que viene y que [G]va que viene y que [C]va
{end_of_chorus}
{start_of_chorus}
{comment: %section_title: EN%}
[C]When I get older, [F]I will be stronger!
[Am]they'll call me freedom,
[G]just like the waving fl[C]ag!
𝄆 Now wave your [F]flag now wave your f[Am]lag
now wave your [G]flag now wave your [C]flag 𝄇
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: Ooo%}
𝄆 [C]oooo,[F]ooo,[Am]ooooo[G] 𝄇
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: Ooo%}
{end_of_chorus}
{start_of_verse}
[C]Da nos vida, [F]danos fuego,
[Am]que nos lleve [G]a lo alto,
[C]campeones [F]o vencidos,
[Am]pero unidos [G]a intentarlo,
{end_of_verse}
{start_of_verse}
[C]In the streets our [F]hands are liftin',
[Am]as we lose our [G]inhibitions
[C]celebration [F]is around us,
[Am]every nation [G]all around us!
{end_of_verse}
{start_of_bridge}
{comment: %section_title: Pre-chorus%}
[C]Singing forever [F]young,
singing s[Am]ongs underneath the [G]sun!
let's rej[C]oice the beautiful [F]game
and tog[Am]ether at the end of the [G]day
we all say
{end_of_bridge}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: ES%}
Unidos [C]seremos grandes, [F]seremos fuertes
s[Am]omos un pueblo [G]bandera de libert[C]ad,
que viene y que [F]va que viene y que [Am]va,
que viene y que [G]va que viene y que [C]va
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: ES%}
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: EN%}
[C]When I get older, [F]I will be stronger!
[Am]they'll call me freedom,
[G]just like the waving fl[C]ag!
𝄆 Now wave your [F]flag now wave your f[Am]lag
now wave your [G]flag now wave your [C]flag 𝄇
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: EN%}
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: Ooo%}
𝄆 [C]oooo,[F]ooo,[Am]ooooo[G] 𝄇
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: Ooo%}
{end_of_chorus}
    `.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
    it("Traband: Vlaštovky", () => {
      const input = `
{start_of_verse: Intro}
Óóó[Dmi][Ami][B][F][Dmi][Ami][B][F]
Óóó[Dmi][Ami][B][F][Dmi][Ami][F][G][A]
{end_of_verse}

{start_of_verse}
[Dmi]Každé jaro [Ami]z velké dáli,
[B]vlaštovky k nám [F]přilétaly,
[Dmi]někdy až [C]dovnitř do stave[Ami]ní.
{end_of_verse}

{start_of_verse}
[Dmi]Pod střechou se [Ami]uhnízdily
[B]a lidé, kteří [F]uvnitř žili,
[Dmi]rozuměli [C]jejich švitoře[Ami]ní.
{end_of_verse}

{start_of_chorus: R1}
[Dmi]O dalekých [Ami]krajích,
hlubokých [B]mořích, divokých [F]řekách,
o vysokých [Dmi]horách,
které je [C]nutné přelét[Ami]nout.

[Dmi]O nebeských [Ami]stezkách,
zářících [B]hvězdách, o cestách [F]domů,
o korunách [Dmi]stromů,
kde je [C]možné odpoči[Ami]nout.
{end_of_chorus}

{verse: Intro}

{start_of_verse}
[Dmi]Jsme z míst, která [Ami]jsme zabydlili,
[B]z hnízd, která jsme [F]opustili,
[Dmi]z cest, které [C]končí na bře[Ami]hu.
{end_of_verse}

{start_of_verse}
[Dmi]Jsme z lidí i [Ami]z všech bytostí,
[B]jsme z krve, [F]z masa, z kostí,
[Dmi]jsme ze vzpomínek, [C]snů a z příbě[Ami]hů.
{end_of_verse}

{start_of_chorus}
[Dmi]Jsme jako ti [Ami]ptáci,
z papíru [B]draci, létáme v [F]mracích
a pak se [Dmi]vracíme zpátky
tam, kde při[C]poutaní [Ami]jsme.

[Dmi]Jsme lidské by[Ami]tosti
z masa a [B]kostí, jsme jenom [F]hosti
na tomhle [Dmi]světě,
přicházíme, [C]odchází[Ami]me.
{end_of_chorus}

{start_of_chorus}
[Dmi]A chceme mít [Ami]jisto,
že někde [B]místo, že někde je [F]hnízdo,
odkud jsme [Dmi]přišli
a kam zas [C]potom půjdeme [Ami]spát,

[Dmi]Že někde je [Ami]domov,
že někde je [B]hnízdo, útulno [F]čisto,
že někde je [Dmi]někdo,
kdo čeká na [C]nás, na ná[Ami]vrat.
{end_of_chorus}

{start_of_variant: replace_first_line}
[Dmi]Tam v dalekých [Ami]krajích,
{end_of_variant}
{chorus: R1}
{chorus: R1}

{verse: Intro}`.trim();

      const expected = `{start_of_verse}
{comment: %section_title: Intro%}
Óóó[Dmi][Ami][B][F][Dmi][Ami][B][F]
Óóó[Dmi][Ami][B][F][Dmi][Ami][F][G][A]
{end_of_verse}
{start_of_verse}
[Dmi]Každé jaro [Ami]z velké dáli,
[B]vlaštovky k nám [F]přilétaly,
[Dmi]někdy až [C]dovnitř do stave[Ami]ní.
{end_of_verse}
{start_of_verse}
[Dmi]Pod střechou se [Ami]uhnízdily
[B]a lidé, kteří [F]uvnitř žili,
[Dmi]rozuměli [C]jejich švitoře[Ami]ní.
{end_of_verse}
{start_of_chorus}
{comment: %section_title: R1%}
[Dmi]O dalekých [Ami]krajích,
hlubokých [B]mořích, divokých [F]řekách,
o vysokých [Dmi]horách,
které je [C]nutné přelét[Ami]nout.
{comment: %empty_line%}
[Dmi]O nebeských [Ami]stezkách,
zářících [B]hvězdách, o cestách [F]domů,
o korunách [Dmi]stromů,
kde je [C]možné odpoči[Ami]nout.
{end_of_chorus}
{start_of_verse}
{comment: %expanded_section%}
{comment: %section_title: Intro%}
Óóó[Dmi][Ami][B][F][Dmi][Ami][B][F]
Óóó[Dmi][Ami][B][F][Dmi][Ami][F][G][A]
{end_of_verse}
{start_of_verse}
{comment: %shorthand_section%}
{comment: %section_title: Intro%}
{end_of_verse}
{start_of_verse}
[Dmi]Jsme z míst, která [Ami]jsme zabydlili,
[B]z hnízd, která jsme [F]opustili,
[Dmi]z cest, které [C]končí na bře[Ami]hu.
{end_of_verse}
{start_of_verse}
[Dmi]Jsme z lidí i [Ami]z všech bytostí,
[B]jsme z krve, [F]z masa, z kostí,
[Dmi]jsme ze vzpomínek, [C]snů a z příbě[Ami]hů.
{end_of_verse}
{start_of_chorus}
{comment: %section_title: R%}
[Dmi]Jsme jako ti [Ami]ptáci,
z papíru [B]draci, létáme v [F]mracích
a pak se [Dmi]vracíme zpátky
tam, kde při[C]poutaní [Ami]jsme.
{comment: %empty_line%}
[Dmi]Jsme lidské by[Ami]tosti
z masa a [B]kostí, jsme jenom [F]hosti
na tomhle [Dmi]světě,
přicházíme, [C]odchází[Ami]me.
{end_of_chorus}
{start_of_chorus}
{comment: %section_title: R%}
[Dmi]A chceme mít [Ami]jisto,
že někde [B]místo, že někde je [F]hnízdo,
odkud jsme [Dmi]přišli
a kam zas [C]potom půjdeme [Ami]spát,
{comment: %empty_line%}
[Dmi]Že někde je [Ami]domov,
že někde je [B]hnízdo, útulno [F]čisto,
že někde je [Dmi]někdo,
kdo čeká na [C]nás, na ná[Ami]vrat.
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
[Dmi]Tam v dalekých [Ami]krajích,
hlubokých [B]mořích, divokých [F]řekách,
o vysokých [Dmi]horách,
které je [C]nutné přelét[Ami]nout.
{comment: %empty_line%}
[Dmi]O nebeských [Ami]stezkách,
zářících [B]hvězdách, o cestách [F]domů,
o korunách [Dmi]stromů,
kde je [C]možné odpoči[Ami]nout.
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
[Dmi]Tam v dalekých [Ami]krajích,...
{end_of_chorus}
{start_of_chorus}
{comment: %expanded_section%}
{comment: %section_title: R1%}
[Dmi]O dalekých [Ami]krajích,
hlubokých [B]mořích, divokých [F]řekách,
o vysokých [Dmi]horách,
které je [C]nutné přelét[Ami]nout.
{comment: %empty_line%}
[Dmi]O nebeských [Ami]stezkách,
zářících [B]hvězdách, o cestách [F]domů,
o korunách [Dmi]stromů,
kde je [C]možné odpoči[Ami]nout.
{end_of_chorus}
{start_of_chorus}
{comment: %shorthand_section%}
{comment: %section_title: R1%}
{end_of_chorus}
{start_of_verse}
{comment: %expanded_section%}
{comment: %section_title: Intro%}
Óóó[Dmi][Ami][B][F][Dmi][Ami][B][F]
Óóó[Dmi][Ami][B][F][Dmi][Ami][F][G][A]
{end_of_verse}
{start_of_verse}
{comment: %shorthand_section%}
{comment: %section_title: Intro%}
{end_of_verse}`.trim();

      const result = preparseDirectives(input);
      expect(result).toBe(expected);
    });
  });
});
