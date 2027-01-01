// these are used to pass information about collapsed/shorthand sections to post-processing
// this is an ugly solution but the alternative appears to be writing my own parser
export const EXPANDED_SECTION_DIRECTIVE = "{comment: %expanded_section%}";
export const SHORTHAND_SECTION_DIRECTIVE = "{comment: %shorthand_section%}";

export type VariantHandler = (
  originalLines: string[],
  variantContent: string[],
  repeat: boolean,
  sectionTitle: string,
  args: string[],
) => string[];

function getLyricStartIdx(lines: string[]) {
  return lines[1]?.startsWith("{comment: %section_title") ? 2 : 1;
}

export const variantHandlers: Record<string, VariantHandler> = {
  replace_last_line: (lines, content, repeat, sectionTitle) => {
    if (repeat) {
      const lyricStartIdx = getLyricStartIdx(lines);
      return [
        lines[0],
        sectionTitle,
        ...lines.slice(lyricStartIdx, -2),
        content[0],
        ...lines.slice(-1),
      ];
    } else {
      return [lines[0], sectionTitle, "..." + content[0], ...lines.slice(-1)];
    }
  },

  replace_last_n_lines: (lines, content, repeat, sectionTitle, args) => {
    const n = parseInt(args[0] || "1", 10);
    const lyricStartIdx = getLyricStartIdx(lines);
    const totalLyrics = lines.length - 1 - lyricStartIdx;
    const linesToReplace = Math.min(n, Math.max(0, totalLyrics));

    if (repeat) {
      return [
        lines[0],
        sectionTitle,
        ...lines.slice(lyricStartIdx, -(linesToReplace + 1)),
        content[0],
        ...lines.slice(-1),
      ];
    } else {
      return [lines[0], sectionTitle, "..." + content[0], ...lines.slice(-1)];
    }
  },

  append_content: (lines, content, repeat, sectionTitle) => {
    if (repeat) {
      const lyricStartIdx = getLyricStartIdx(lines);
      return [
        lines[0],
        sectionTitle,
        ...lines.slice(lyricStartIdx, -1),
        content[0],
        ...lines.slice(-1),
      ];
    } else {
      return [lines[0], sectionTitle, "+ " + content[0], ...lines.slice(-1)];
    }
  },

  replace_first_line: (lines, content, repeat, sectionTitle) => {
    if (repeat) {
      const lyricStartIdx = getLyricStartIdx(lines);
      return [
        lines[0],
        sectionTitle,
        content[0],
        ...lines.slice(lyricStartIdx + 1, -1),
        ...lines.slice(-1),
      ];
    } else {
      return [
        lines[0],
        sectionTitle,
        content[0].trim() + "...",
        ...lines.slice(-1),
      ];
    }
  },

  prepend_content: (lines, content, repeat, sectionTitle) => {
    const lyricStartIdx = getLyricStartIdx(lines);
    if (repeat) {
      return [
        lines[0],
        sectionTitle,
        content[0],
        ...lines.slice(lyricStartIdx, -1),
        ...lines.slice(-1),
      ];
    } else {
      return [
        lines[0],
        sectionTitle,
        content[0] + "...",
        ...lines.slice(lyricStartIdx, -1),
        ...lines.slice(-1),
      ];
    }
  },
};

const isBlank = (content: string[]) => content.every((line) => !line.trim());

/**
 * Whether a variant changes the recall below it. An empty one does only if it
 * replaces lines: then they are left out.
 */
export const isEffectiveVariant = (type: string | null, content: string[]) =>
  !isBlank(content) || !!type?.startsWith("replace_");

/**
 * An empty replacement leaves the lines out. The line that is now the last
 * (or first) one then stands in for the variant's content, so that the
 * shorthand shows where to end (or start).
 */
function leaveOutLines(lines: string[], type: string, args: string[]) {
  const lyricStartIdx = getLyricStartIdx(lines);
  const fromStart = type === "replace_first_line";
  const count =
    type === "replace_last_n_lines" ? parseInt(args[0] || "1", 10) : 1;
  let lyrics = lines.slice(lyricStartIdx, -1);
  lyrics = fromStart
    ? lyrics.slice(count)
    : lyrics.slice(0, Math.max(0, lyrics.length - count));
  // an empty line that separated the lines left out
  while (lyrics.length > 0 && !lyrics.at(fromStart ? 0 : -1)?.trim()) {
    if (fromStart) lyrics.shift();
    else lyrics.pop();
  }
  return {
    lines: [...lines.slice(0, lyricStartIdx), ...lyrics, ...lines.slice(-1)],
    type: fromStart ? type : "replace_last_line",
    content: lyrics.slice(fromStart ? 0 : -1).slice(0, 1),
  };
}

export function applyVariant(
  originalLines: string[],
  variantType: string,
  variantContent: string[],
  repeat: boolean,
  sectionTitle: string,
  args: string[] = [],
): string[] {
  const handler = variantHandlers[variantType];

  // Graceful fallback: if handler is missing or content is broken
  if (!handler || originalLines.length < 3) {
    return [
      ...originalLines,
      `{comment: Warning: Unprocessed or Invalid Variant (${variantType})}`,
      ...variantContent,
    ];
  }

  if (isBlank(variantContent)) {
    if (!isEffectiveVariant(variantType, variantContent)) return originalLines;
    const rest = leaveOutLines(originalLines, variantType, args);
    return rest.content.length > 0
      ? applyVariant(rest.lines, rest.type, rest.content, repeat, sectionTitle)
      : [
          originalLines[0],
          repeat ? EXPANDED_SECTION_DIRECTIVE : SHORTHAND_SECTION_DIRECTIVE,
          sectionTitle,
          ...originalLines.slice(-1),
        ];
  }

  // Handle multi-line variant content by joining
  const normalizedContent =
    variantContent.length > 1
      ? [variantContent.join("\n").trim()]
      : variantContent;

  const modifiedLines = handler(
    originalLines,
    normalizedContent,
    repeat,
    sectionTitle,
    args,
  );

  // Inject meta information tag
  return modifiedLines.toSpliced(
    1,
    0,
    repeat ? EXPANDED_SECTION_DIRECTIVE : SHORTHAND_SECTION_DIRECTIVE,
  );
}