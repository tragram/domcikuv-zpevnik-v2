// The help is one Markdown document per language (translators edit it whole).
// For the dialog it is cut into sections at `##` headings; a `#` heading and
// the text below it open a group and travel with the group's first section.

export interface HelpSection {
  key: string;
  title: string;
  body: string;
  groupTitle?: string;
  groupIntro?: string;
}

export function parseHelpSections(markdown: string): HelpSection[] {
  const sections: HelpSection[] = [];
  // A group whose `#` heading was seen but no `##` section yet
  let group: { title: string; intro?: string } | undefined;
  let buffer: string[] = [];
  let inFence = false;

  const flush = () => {
    const text = buffer.join("\n").trim();
    buffer = [];
    if (group) group.intro = text || undefined;
    else if (sections.length > 0) sections[sections.length - 1].body = text;
  };

  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const heading = inFence ? null : /^(#{1,2})\s+(.*)$/.exec(line);
    if (!heading) {
      buffer.push(line);
      continue;
    }
    flush();
    const title = heading[2].trim();
    if (heading[1] === "#") {
      group = { title };
    } else {
      const key = String(sections.length);
      sections.push({ key, title, body: "", groupTitle: group?.title, groupIntro: group?.intro });
      group = undefined;
    }
  }
  flush();
  return sections;
}
