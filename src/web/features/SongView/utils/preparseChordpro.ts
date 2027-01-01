/**
 * Custom ChordPro Parser
 *
 * This module provides functionality for processing ChordPro files:
 * - Handles custom variant directives
 * - Replaces repeated section directives (like chorus)
 */

import {
  applyVariant,
  EXPANDED_SECTION_DIRECTIVE,
  isEffectiveVariant,
  SHORTHAND_SECTION_DIRECTIVE,
  variantHandlers,
} from "./variantHandlers";
import {
  describeStrumIssue,
  parseStrumLine,
  parseTimeSignature,
  type StrumIssue,
} from "src/lib/strumPattern";
export const SECTION_TITLE_COMMENT = (
  repeatKey: string | null,
  consecutiveModifier: string | null,
) => `{comment: %section_title: ${consecutiveModifier}${repeatKey}%}`;
export const EMPTY_LINE = "{comment: %empty_line%}";
/** Section that wraps comment lines outside any section; post-processing styles it. */
export const NOTE_SECTION = "note";
const STANDALONE_COMMENT = /^\s*\{(?:c|comment|ci|comment_italic):[^}]*\}\s*$/;
const NESTED_TAB_POSITION_COMMENT = (id: number) =>
  `{comment: %nested_tab_position: ${id}%}`;
const NESTED_TAB_SOURCE_COMMENT = (id: number) =>
  `{comment: %nested_tab_source: ${id}%}`;
/** Section of a strumming block that stands outside any other section. */
const STRUMMING_SECTION = "strumming";
const STRUMMING_START = /^\s*\{start_of_strumming\b([^}]*)\}/;
const STRUMMING_END = /^\s*\{end_of_strumming\}/;
/** Ends an unclosed strumming block: any section directive or recall. */
const SECTION_DIRECTIVE =
  /^\s*\{(?:(?:start|end)_of_|(?:verse|chorus|bridge|interlude)\s*[:}])/;
/**
 * ChordSheetJS cannot nest sections, so the directives of a strumming block
 * become comments around its lines. Post-processing draws what is in between.
 */
const STRUMMING_START_COMMENT = (timeSignature: string) =>
  `{comment: %strumming_start${timeSignature && `: ${timeSignature}`}%}`;
const STRUMMING_END_COMMENT = "{comment: %strumming_end%}";

/**
 * Warnings come in two kinds:
 * - authoring warnings: the song still renders as meant, either because the
 *   problem was fixed automatically (unclosed section, missing recall with a
 *   fallback) or because only the notation is off (strumming). Only the editor
 *   shows them; readers have nothing to act on.
 * - reader warnings ("Warning:" and "Error:" comments emitted unconditionally):
 *   some of the song's text could not be placed and is shown raw, so every
 *   view explains why.
 */
export interface PreparseOptions {
  /** Emit authoring warnings too. */
  showEditorWarnings?: boolean;
}

const warningComment = (text: string) =>
  // braces would end the comment directive early
  `{comment: Warning: ${text.replace(/[{}]/g, "")}}`;

const strumWarning = (issue: StrumIssue, line?: string) =>
  `${describeStrumIssue(issue)}${line ? ` (${line.trim()})` : ""}`;

interface StrummingBlock {
  /** The lines between marker comments, joined. Empty if there are none. */
  content: string;
  /** Texts of authoring warnings. */
  warnings: string[];
  /** Index of the first line after the block. */
  nextIndex: number;
}

/** Reads the strumming block that starts on the given line. */
function readStrummingBlock(lines: string[], start: number): StrummingBlock {
  const warnings: string[] = [];
  const [, args, label] = lines[start]
    .match(STRUMMING_START)![1]
    .match(/^([^:]*)(?::(.*))?$/)!;
  const timeSignature = parseTimeSignature(args);
  if (args.trim() && !timeSignature) {
    warnings.push(strumWarning({ type: "invalidTimeSignature", value: args.trim() }));
  }
  if (label?.trim()) {
    warnings.push("Strumming cannot have a label. Put it in an interlude with that label.");
  }

  let end = start + 1;
  while (end < lines.length && !SECTION_DIRECTIVE.test(lines[end])) end++;
  const isClosed = end < lines.length && STRUMMING_END.test(lines[end]);
  if (!isClosed) warnings.push("Strumming was not closed. Closing it automatically.");

  const content = lines.slice(start + 1, end);
  for (const line of content) {
    const { kind, issues } = parseStrumLine(line, timeSignature);
    // one warning for a line with forbidden content, whatever its measures
    const shown = kind === "invalid"
      ? issues.filter((issue) => issue.type === "unknownText").slice(0, 1)
      : issues;
    warnings.push(...shown.map((issue) => strumWarning(issue, line)));
  }
  const text = content.join("\n").trim();
  const marker = STRUMMING_START_COMMENT(
    timeSignature ? `${timeSignature.beats}/${timeSignature.unit}` : "",
  );
  return {
    content: text && [marker, text, STRUMMING_END_COMMENT].join("\n"),
    warnings,
    nextIndex: isClosed ? end + 1 : end,
  };
}

/**
 * ChordSheetJS supports tab sections, but cannot nest sections: opening a tab
 * inside a verse (or interlude) closes the parent section. Preserve nested tab
 * content as top-level tab sections and restore their native HTML markup after
 * formatting.
 */
/**
 * Default section directives
 */
const DEFAULT_SECTION_DIRECTIVES = ["chorus", "bridge", "verse", "interlude"];
const DEFAULT_SECTION_LABELS = ["R", "B", "", "I"];
const DEFAULT_SECTION_SHORTHANDS = ["R", "B", "V", "I"];

// ==================== DIRECTIVE PROCESSING ====================

/**
 * Detects sequences of consecutive identical directive recalls and returns information
 * about them for compression
 *
 * @param content - Content lines to analyze
 * @param position - Current position in content
 * @param callRegex - Regular expression to match directive calls
 * @returns Object with information about consecutive recalls
 */
function detectConsecutiveRecalls(
  content: string[],
  position: number,
  callRegex: RegExp,
): { count: number; key: string; lastIndex: number } {
  let consecutiveRecalls = 0;
  let currentKey = "";
  let lastIndex = position;

  // Look ahead for consecutive recalls of the same directive
  while (lastIndex < content.length) {
    if (!content[lastIndex].trim()) {
      // ignore empty lines
      lastIndex++;
      continue;
    }
    const callMatch = content[lastIndex].match(callRegex);
    if (!callMatch) break;

    const matchKey = callMatch[1] || "";

    // First recall or keys match
    if (consecutiveRecalls === 0 || matchKey === currentKey) {
      consecutiveRecalls++;
      currentKey = matchKey;
      lastIndex++;
    } else {
      break; // Different key, end the streak
    }
  }

  return {
    count: consecutiveRecalls,
    key: currentKey,
    lastIndex: lastIndex - 1,
  };
}

/**
 * Replaces shorthand directives with both their full content and shorthand version.
 * This means that postprocessing needs to be applied to the HTML after parsing by the chordpro parser to hide either one.
 *
 * Compresses consecutive directive recalls.
 *
 * Also replaces custom extensions to the ChordPro format with stuff that can be parsed by a regular ChordPro parser.
 *
 *
 * @param song - The ChordPro song content
 * @param directives - Array of directive names to process
 * @param labels - Array of labels corresponding to directives shown when expanded
 * @param shortHands - Array of shorthand identifiers corresponding to directives shown when collapsed
 * @param options - Which warnings to emit; all of them by default
 * @returns Processed song with expanded directives and compressed recalls
 */
export function preparseDirectives(
  song: string,
  directives: string[] = DEFAULT_SECTION_DIRECTIVES,
  labels: string[] = DEFAULT_SECTION_LABELS,
  shortHands: string[] = DEFAULT_SECTION_SHORTHANDS,
  { showEditorWarnings = true }: PreparseOptions = {},
): string {
  /** An authoring warning, as the lines to emit (none outside the editor). */
  const editorWarning = (text: string): string[] =>
    showEditorWarnings ? [warningComment(text)] : [];
  // Validate inputs
  if (
    directives.length !== labels.length ||
    directives.length !== shortHands.length
  ) {
    throw new Error(
      "Directives, labels and shortHands must be the same length.",
    );
  }

  // Section content by directive and key. Maps (not plain objects) so user
  // labels like "__proto__" can't collide with Object.prototype
  const directiveMaps: { [directive: string]: Map<string, string[]> } = {};
  // Most recently closed section key per directive, used as recall fallback
  const lastSectionKey: { [directive: string]: string } = {};

  // Create regex patterns for each directive
  const directiveRegexes = directives.map((directive, i) => ({
    directive,
    label: labels[i],
    shortHand: shortHands[i],
    // {start_of_interlude 4/4: I1} is from before strumming had a block of its
    // own. The time signature no longer does anything.
    startRegex: new RegExp(
      `^\\{start_of_${directive}${
        directive === "interlude" ? "(?:\\s+(?<args>[^:}]*?))?\\s*" : ""
      }(?::\\s*(?<label>[\\w\\-_+. \\p{L}]+))?\\}`,
      "u",
    ),
    endRegex: new RegExp(`^\\{end_of_${directive}\\}`, "u"),
    callRegex: new RegExp(
      `^\\{${directive}(?::\\s*([\\w\\-_+. \\p{L}]+))?\\}`,
      "u",
    ),
  }));

  // Default key for when none is specified
  // make the default key hopefully weird enough that no chordpro file will include it
  const defaultKey = "a4c0d35c95a63a805915367dcfe6b751";
  /** How a section key is named in messages: never the internal default key. */
  const keyName = (key: string, directive: string) =>
    key === defaultKey ? `unlabelled ${directive}` : key;

  // Track current state
  let currentDirective: string | null = null;
  let currentContent: string[] | null = null;
  let currentKey: string | null = null;
  // Warnings about the open section's content. They go at the end of the
  // emitted definition (above the section, ChordSheetJS would merge them into
  // its paragraph and lose the section type) and not into the stored copy,
  // so recalls do not repeat them.
  let sectionWarnings: string[] = [];
  const takeSectionWarnings = () => {
    const warnings = sectionWarnings;
    sectionWarnings = [];
    return warnings;
  };
  /** The emitted definition: the section with its warnings before the end directive. */
  const withSectionWarnings = (content: string[]) => {
    const warnings = takeSectionWarnings();
    return warnings.length === 0
      ? content
      : [...content.slice(0, -1), ...warnings, content[content.length - 1]];
  };
  let currentVariationType: string | null = null;
  let currentVariationArgs: string[] = [];
  let currentVariationContent: string[] | null = null;
  let variantActive = false;
  /** A variant that waits for the recall below it. */
  const hasPendingVariant = () =>
    currentVariationContent !== null &&
    isEffectiveVariant(currentVariationType, currentVariationContent);

  // Regex for variants
  const variantStartRegex =
    /^\{start_of_variant:\s*([\w\-_+]+)(?::\s*(\d+))?\}/;
  const variantEndRegex = /^\{end_of_variant\}/;

  // Process each line of the song
  const processedLines: string[] = [];
  const extractedNestedTabs: string[] = [];
  const songLines = song.split("\n");

  let i = 0;
  while (i < songLines.length) {
    const line = songLines[i];

    // Check for variant start
    const variantStartMatch = line.match(variantStartRegex);
    if (variantStartMatch) {
      const type = variantStartMatch[1];
      const arg = variantStartMatch[2];

      if (!variantHandlers[type]) {
        // GRACEFUL FALLBACK: Render invalid variant as a comment, keep the text
        processedLines.push(`{comment: Invalid variant type: ${type}}`);
        currentVariationType = null;
        variantActive = true;
      } else {
        currentVariationType = type;
        currentVariationArgs = arg ? [arg] : [];
        variantActive = true;
      }
      currentVariationContent = [];
      i++;
      continue;
    }

    // Check for variant end
    const variantEndMatch = line.match(variantEndRegex);
    if (variantEndMatch) {
      variantActive = false;
      i++;
      continue;
    }

    // Collect variant content
    if (variantActive) {
      // A section directive in there would end the section it is put into
      if (STRUMMING_START.test(line) || STRUMMING_END.test(line)) {
        if (STRUMMING_START.test(line)) {
          processedLines.push(...editorWarning("A variant cannot contain strumming."));
        }
        i++;
        continue;
      }
      if (currentVariationContent !== null) {
        currentVariationContent.push(line);
      }
      i++;
      continue;
    }

    // ChordSheetJS has a single active-section state, so a {start_of_tab}
    // inside a section would otherwise end the enclosing verse/interlude.
    // Keep top-level tabs native, but replace a complete nested tab block with
    // a lossless comment that post-processing restores as a .tab element.
    if (currentContent !== null && line.trim() === "{start_of_tab}") {
      let tabEndIndex = -1;
      let tabDepth = 1;
      let hasNestedTab = false;
      for (let tabIndex = i + 1; tabIndex < songLines.length; tabIndex++) {
        const tabLine = songLines[tabIndex].trim();
        if (tabLine === "{start_of_tab}") {
          tabDepth++;
          hasNestedTab = true;
        } else if (tabLine === "{end_of_tab}") {
          tabDepth--;
        }
        if (tabDepth === 0) {
          tabEndIndex = tabIndex;
          break;
        }
        // Do not accidentally consume a later tab's closing directive when
        // this tab itself is unclosed within the current section.
        if (tabLine === `{end_of_${currentDirective}}`) break;
      }
      if (tabEndIndex !== -1) {
        if (hasNestedTab) {
          currentContent.push(
            "{comment: Error: Tabs cannot be nested inside another tab.}",
          );
        } else {
          const tabId = extractedNestedTabs.length;
          currentContent.push(NESTED_TAB_POSITION_COMMENT(tabId));
          extractedNestedTabs.push(
            [
              "{start_of_tab}",
              ...songLines.slice(i + 1, tabEndIndex),
              "{end_of_tab}",
              NESTED_TAB_SOURCE_COMMENT(tabId),
            ].join("\n"),
          );
        }
        i = tabEndIndex + 1;
        continue;
      }
    }

    if (STRUMMING_START.test(line)) {
      const { content, warnings, nextIndex } = readStrummingBlock(songLines, i);
      const comments = warnings.flatMap(editorWarning);
      if (currentContent !== null) {
        // a single item, so that variants cannot replace a part of the block
        if (content) currentContent.push(content);
        sectionWarnings.push(...comments);
      } else if (content || comments.length > 0) {
        processedLines.push(
          [
            `{start_of_${STRUMMING_SECTION}}`,
            ...(content ? [content] : []),
            ...comments,
            `{end_of_${STRUMMING_SECTION}}`,
          ].join("\n"),
        );
      }
      i = nextIndex;
      continue;
    }
    if (STRUMMING_END.test(line)) {
      const comments = editorWarning("Strumming was closed, but not started.");
      (currentContent ? sectionWarnings : processedLines).push(...comments);
      i++;
      continue;
    }

    let directiveMatched = false;
    for (const {
      directive,
      label,
      shortHand,
      startRegex,
      endRegex,
      callRegex,
    } of directiveRegexes) {
      // Directive start
      const startMatch = line.match(startRegex);
      if (startMatch) {
        if (currentContent && currentDirective) {
          const previousDirective = currentDirective;
          const previousKey: string = currentKey || defaultKey;
          currentContent.push(
            ...editorWarning(
              `Section "${directive}" was started before "${previousDirective}" was closed. Closing "${previousDirective}" automatically.`,
            ),
            `{end_of_${previousDirective}}`,
          );
          directiveMaps[previousDirective] ??= new Map();
          directiveMaps[previousDirective].set(previousKey, currentContent);
          lastSectionKey[previousDirective] = previousKey;

          const emittedContent = [...currentContent];
          if (previousKey !== defaultKey) {
            currentContent.splice(
              1,
              0,
              SECTION_TITLE_COMMENT(previousKey, ""),
            );
            emittedContent.splice(
              1,
              0,
              SECTION_TITLE_COMMENT(previousKey, ""),
            );
          }
          processedLines.push(withSectionWarnings(emittedContent).join("\n"));
        }

        currentDirective = directive;
        const sectionLabel = startMatch.groups?.label;
        currentKey = sectionLabel || label || defaultKey;
        // ChordSheetJS must not see an old time signature
        currentContent = [
          `{start_of_${directive}${sectionLabel ? `: ${sectionLabel}` : ""}}`,
        ];
        const args = startMatch.groups?.args?.trim();
        if (args) {
          sectionWarnings.push(
            ...editorWarning(`"${args}" belongs to start_of_strumming, not to the interlude.`),
          );
        }
        directiveMaps[directive] ??= new Map();
        directiveMatched = true;
        break;
      }

      // Directive end
      const endMatch = line.match(endRegex);
      if (endMatch && currentContent && currentDirective === directive) {
        currentContent.push(line);
        if (!currentKey) currentKey = defaultKey;

        directiveMaps[directive].set(currentKey, currentContent);
        lastSectionKey[directive] = currentKey;

        // Recalls directly below the definition mean "sing this section again
        // right away", so they condense into the definition's own title as a
        // "(Nx)" multiplier instead of separate recall blocks. A pending
        // variant must not be absorbed — it applies to the recall below it.
        let consecutiveModifier = "";
        if (!hasPendingVariant()) {
          const consecutiveInfo = detectConsecutiveRecalls(
            songLines,
            i + 1,
            callRegex,
          );
          const recallKey = consecutiveInfo.key || label || defaultKey;
          if (consecutiveInfo.count > 0 && recallKey === currentKey) {
            consecutiveModifier = `(${consecutiveInfo.count + 1}x) `;
            i = consecutiveInfo.lastIndex;
          }
        }

        // The stored copy must keep the plain title — recalls elsewhere in
        // the song reuse it and must not inherit this multiplier
        const emittedContent = [...currentContent];
        if (currentKey !== defaultKey) {
          currentContent.splice(1, 0, SECTION_TITLE_COMMENT(currentKey, ""));
          emittedContent.splice(
            1,
            0,
            SECTION_TITLE_COMMENT(currentKey, consecutiveModifier),
          );
        } else if (consecutiveModifier) {
          emittedContent.splice(
            1,
            0,
            SECTION_TITLE_COMMENT(label, consecutiveModifier),
          );
        }

        processedLines.push(withSectionWarnings(emittedContent).join("\n"));
        currentDirective = null;
        currentContent = null;
        currentKey = null;
        directiveMatched = true;
        break;
      }

      // Check for (consecutive) directive recalls
      const callMatch = line.match(callRegex);
      if (callMatch) {
        if (currentContent !== null) {
          currentContent.push(
            `{comment: Error: Cannot recall from within a section.}`,
          );
          directiveMatched = true;
          break;
        }

        let consecutiveModifier = "";
        // A pending variant applies only to the recall directly below it,
        // so it must not be condensed into a "(Nx)" multiplier
        const consecutiveInfo =
          hasPendingVariant()
            ? { count: 1, key: "", lastIndex: i }
            : detectConsecutiveRecalls(songLines, i, callRegex);

        if (consecutiveInfo.count > 1) {
          // We found consecutive recalls of the same directive
          consecutiveModifier = `(${consecutiveInfo.count}x) `;
          i = consecutiveInfo.lastIndex;
        }

        let directiveKey = callMatch[1] || label || defaultKey;
        let contentToInsert: string[] = [];

        const storedContent = directiveMaps[directive]?.get(directiveKey);
        if (storedContent) {
          contentToInsert = [...storedContent];
        } else {
          // GRACEFUL FALLBACK: Attempt to find fallback, otherwise render comment
          const fallbackKey = lastSectionKey[directive];
          const fallbackContent = fallbackKey
            ? directiveMaps[directive]?.get(fallbackKey)
            : undefined;
          if (fallbackKey && fallbackContent) {
            processedLines.push(
              ...editorWarning(
                `Recalled part "${keyName(directiveKey, directive)}" not found. Using "${keyName(fallbackKey, directive)}" instead.`,
              ),
            );
            directiveKey = fallbackKey;
            contentToInsert = [...fallbackContent];
          } else {
            processedLines.push(
              `{comment: Error: Recalled part "${directive}" not found. No previous section recorded.}`,
            );
            processedLines.push(line); // Preserve original line so data isn't lost
            directiveMatched = true;
            break;
          }
        }

        const sectionTitleExpanded = SECTION_TITLE_COMMENT(
          directiveKey === defaultKey ? label : directiveKey,
          consecutiveModifier,
        );
        const sectionTitleShortHand = SECTION_TITLE_COMMENT(
          directiveKey === defaultKey ? shortHand : directiveKey,
          consecutiveModifier,
        );

        // Apply Variant
        if (currentVariationContent && hasPendingVariant()) {
          if (!currentVariationType) {
            // Unrecognized variant, but we collected lines
            processedLines.push(
              `{comment: Warning: Lost variant contents applied here.}`,
            );
            processedLines.push(...currentVariationContent);

            // Check if title comment is already present
            const hasTitle = contentToInsert[1]?.startsWith(
              "{comment: %section_title",
            );

            contentToInsert = [
              contentToInsert[0],
              EXPANDED_SECTION_DIRECTIVE,
              hasTitle ? contentToInsert[1] : sectionTitleExpanded,
              ...contentToInsert.slice(hasTitle ? 2 : 1, -1),
              `{end_of_${directive}}`,
              `{start_of_${directive}}`,
              SHORTHAND_SECTION_DIRECTIVE,
              sectionTitleShortHand,
              `{end_of_${directive}}`,
            ];
          } else {
            const expandedContent = applyVariant(
              contentToInsert,
              currentVariationType,
              currentVariationContent,
              true,
              sectionTitleExpanded,
              currentVariationArgs,
            );
            const shorthandContent = applyVariant(
              contentToInsert,
              currentVariationType,
              currentVariationContent,
              false,
              sectionTitleShortHand,
              currentVariationArgs,
            );
            contentToInsert = expandedContent.concat(shorthandContent);
          }
        } else {
          // Standard Recall. A strumming block is one item, but it can have
          // several lines between its two markers.
          const singleLineLyric =
            contentToInsert.length === 3 &&
            contentToInsert[1].split("\n").length <= 3
              ? contentToInsert[1]
              : null;

          // Condensed recalls must carry the "(Nx)" marker in the expanded
          // block too, otherwise all repetitions but one silently disappear
          // when sections are shown expanded
          const hasTitle = contentToInsert[1]?.startsWith(
            "{comment: %section_title",
          );
          const expandedBody = consecutiveModifier
            ? [sectionTitleExpanded, ...contentToInsert.slice(hasTitle ? 2 : 1)]
            : contentToInsert.slice(1);

          contentToInsert = [
            contentToInsert[0],
            EXPANDED_SECTION_DIRECTIVE,
            ...expandedBody,
            `{start_of_${directive}}`,
            SHORTHAND_SECTION_DIRECTIVE,
            sectionTitleShortHand,
            ...(singleLineLyric !== null ? [singleLineLyric] : []), // Inject single lyric line if exactly 3 lines long
            `{end_of_${directive}}`,
          ];
        }

        currentVariationType = null;
        currentVariationArgs = [];
        currentVariationContent = null;

        // Use a strict null/undefined check to prevent dropping empty lines ("")
        processedLines.push(
          contentToInsert
            .filter((c) => c !== null && c !== undefined)
            .join("\n"),
        );
        directiveMatched = true;
      }
    }

    // Add regular lines
    if (!directiveMatched) {
      if (currentContent !== null) {
        currentContent.push(line);
      } else if (STANDALONE_COMMENT.test(line)) {
        // ChordSheetJS would merge a loose comment into the paragraph of the
        // section that follows and lose that section's type: a section of its
        // own keeps it apart. Consecutive comments share one.
        const previous = processedLines[processedLines.length - 1];
        if (previous?.startsWith(`{start_of_${NOTE_SECTION}}`)) {
          processedLines[processedLines.length - 1] = previous.replace(
            `\n{end_of_${NOTE_SECTION}}`,
            `\n${line}\n{end_of_${NOTE_SECTION}}`,
          );
        } else {
          processedLines.push(
            `{start_of_${NOTE_SECTION}}\n${line}\n{end_of_${NOTE_SECTION}}`,
          );
        }
      } else if (line !== null && line !== undefined) {
        processedLines.push(line);
      }
    }
    i++;
  }

  // GRACEFUL FALLBACK: unterminated blocks at the end of the song must not
  // swallow the lines collected into them
  if (currentVariationContent && currentVariationContent.length > 0) {
    processedLines.push(
      "{comment: Warning: Unapplied variant contents found at the end of the song.}",
      ...currentVariationContent,
    );
  }
  if (currentContent && currentDirective) {
    if (currentKey && currentKey !== defaultKey) {
      currentContent.splice(1, 0, SECTION_TITLE_COMMENT(currentKey, ""));
    }
    processedLines.push(
      [
        ...currentContent,
        ...takeSectionWarnings(),
        ...editorWarning("Unclosed section at the end of the song."),
        `{end_of_${currentDirective}}`,
      ].join("\n"),
    );
  }

  // Keep extracted tabs at top level so ChordSheetJS can parse them natively.
  processedLines.push(...extractedNestedTabs);

  function hideTitles(text: string) {
    const pattern = new RegExp(
      `\\{start_of_(${directives.join("|")}):[^}]*\\}`,
      "g",
    );
    return text.replace(pattern, "{start_of_$1}");
  }

  return (
    processedLines
      .map((l) => (l ? l.trim() : null))
      .filter((p) => p !== null)
      // replace empty lines because chordsheetJS aggressively splits sections into paragraphs
      // (only multi-line blocks, i.e. sections — top-level lines keep their meaning)
      .map((l) =>
        l.includes("\n")
          ? l
              .split("\n")
              .map((line) => (line.trim() === "" ? EMPTY_LINE : line))
              .join("\n")
          : l,
      )
      // hide section titles so chordsheetJS doesn't duplicate them
      .map((l) => hideTitles(l))
      .join("\n")
      .trim()
  );
}
