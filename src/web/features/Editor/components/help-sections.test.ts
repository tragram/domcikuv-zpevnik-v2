import { describe, expect, it } from "vitest";
import { parseHelpSections } from "./help-sections";
import helpEn from "./help.en.md?raw";
import helpCs from "./help.cs.md?raw";

describe("parseHelpSections", () => {
  it("cuts at ## headings and attaches each # heading and intro to the next section", () => {
    const md = "# Basics\nIntro text\n## Chords\nUse [C]\n## Envs\nWrap\n# Extra\n## Recalls\nBody";
    expect(parseHelpSections(md)).toEqual([
      { key: "0", title: "Chords", body: "Use [C]", groupTitle: "Basics", groupIntro: "Intro text" },
      { key: "1", title: "Envs", body: "Wrap", groupTitle: undefined, groupIntro: undefined },
      { key: "2", title: "Recalls", body: "Body", groupTitle: "Extra", groupIntro: undefined },
    ]);
  });

  it("keeps ### headings and lines inside code fences in the section body", () => {
    const md = "# G\n## S\n```\n# not a heading\n```\n### Sub\ntext";
    const sections = parseHelpSections(md);
    expect(sections).toHaveLength(1);
    expect(sections[0].body).toBe("```\n# not a heading\n```\n### Sub\ntext");
  });

  it("gives both shipped help files the same structure", () => {
    const shape = (md: string) => parseHelpSections(md).map((s) => Boolean(s.groupTitle));
    expect(shape(helpEn)).toEqual(shape(helpCs));
    expect(shape(helpEn).length).toBeGreaterThan(0);
  });
});
