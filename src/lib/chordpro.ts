import type { EditorState } from "./song-types";
import { joinList, splitList } from "./text-list";

/**
 * Every metadata directive and the song field it fills, in the order they are
 * written. Reading, writing, stripping and highlighting all follow this table.
 */
export const metadataDirectives = {
  title: "title",
  artist: "artist",
  tag: "tags", // the standard ChordPro name; one tag per line
  featuredIn: "featuredIn",
  originalSong: "originalSong",
  key: "key",
  capo: "capo",
  tempo: "tempo",
  range: "range",
  language: "language",
  startMelody: "startMelody",
  time: "timeSignature", // the standard ChordPro name for the meter
} as const satisfies Record<string, keyof EditorState>;

type MetadataField =
  (typeof metadataDirectives)[keyof typeof metadataDirectives];

/** Written as one line per value. */
export const isRepeatedField = (field: MetadataField): field is "artist" | "tags" =>
  field === "artist" || field === "tags";

const fieldsByName = new Map<string, MetadataField>([
  ["t", "title"], // standard short form
  ...Object.entries(metadataDirectives).map(
    ([name, field]) => [name.toLowerCase(), field] as const,
  ),
]);

/** The accepted names in lower case; sheets may use any case. */
export const metadataDirectiveNames = [...fieldsByName.keys()];

const matchDirective = (line: string) => line.match(/^\s*\{([a-z]+):([^}]*)\}\s*$/i);

function readMetadataLine(line: string) {
  const match = matchDirective(line);
  const field = match && fieldsByName.get(match[1].toLowerCase());
  return field ? { field, value: match[2].trim() } : undefined;
}

export function parseMetadata(content: string): Partial<EditorState> {
  const metadata: Partial<EditorState> = {};
  for (const line of content.split("\n")) {
    const directive = readMetadataLine(line);
    if (!directive) continue;
    const { field, value } = directive;
    if (field === "capo") {
      // Skip NaN (e.g. while the user is mid-typing "{capo: }") so the
      // metadata field doesn't flash "NaN".
      const capo = parseInt(value, 10);
      if (!Number.isNaN(capo)) metadata.capo = capo;
    } else if (isRepeatedField(field)) {
      metadata[field] = joinList([...splitList(metadata[field] ?? ""), value]);
    } else {
      metadata[field] = value;
    }
  }
  return metadata;
}

export function replaceRepetitions(content: string): string {
  // Handle various repetition patterns:
  // [:  :] - simple repeat
  // |:  :| - bar repeat
  // ||: :|| - double bar repeat
  // Allow spanning multiple lines but not crossing section boundaries

  // Split content into sections based on {start_of_*} and {end_of_*}
  const sectionRegex = /(\{(?:start_of_|end_of_)[^}]+\})/g;
  const parts = content.split(sectionRegex);
  const patterns = [
    { regex: /\|\|:\s*([^{}]+?)\s*:\|\|/g, symbols: "𝄆 $1 𝄇" },
    { regex: /\|:\s*([^{}]+?)\s*:\|/g, symbols: "𝄆 $1 𝄇" },
    { regex: /\[:\s*([^{}]+?)\s*:\]/g, symbols: "𝄆 $1 𝄇" },
  ];

  // Process each part, but skip section markers themselves
  return parts
    .map((part) => {
      // Don't process section markers
      if (part.match(/^\{(?:start_of_|end_of_)[^}]+\}$/)) {
        return part;
      }

      let result = part;
      patterns.forEach(({ regex, symbols }) => {
        result = result.replace(regex, symbols);
      });

      return result;
    })
    .join("");
}

export function normalizeWhitespace(content: string): string {
  // Trim leading and trailing whitespace from the entire content
  const trimmed = content.trim();

  // Split content into lines
  const lines = trimmed.split("\n");
  const processed: string[] = [];
  let section: string | null = null;
  let justEnteredSection = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    const [, edge, type] = line.match(/^\{(start|end)_of_(\w+)[^}]*\}$/) ?? [];
    // Tabs and strumming inside another section are a part of it.
    const isNested =
      section !== null && section !== type && /^(?:tab|strumming)$/.test(type ?? "");
    const isStartDirective = edge === "start" && !isNested;
    const isEndDirective = edge === "end" && !isNested;
    const isOtherDirective =
      !!line.match(/^\{[^}]+\}$/) && !isStartDirective && !isEndDirective;

    // Handle empty lines
    if (line === "") {
      // Preserve empty lines within sections (but not right after start directive)
      if (section !== null && !justEnteredSection) {
        processed.push("");
      }
      continue;
    }

    // Separate top-level blocks with an empty line (except at the start).
    // Inside a section a directive is one of its lines, e.g. a comment: an
    // empty line there would render as a gap in the section.
    if (
      (isStartDirective || (isOtherDirective && section === null)) &&
      processed.length > 0
    ) {
      processed.push("");
    }

    processed.push(line);

    // Track section state
    if (isStartDirective) {
      section = type;
      justEnteredSection = true;
    } else if (isEndDirective) {
      section = null;
      justEnteredSection = false;
    } else {
      justEnteredSection = false;
    }
  }

  return processed.join("\n");
}

/** Splits a sheet into its metadata and the cleaned-up text without it. */
export function parseChordPro(content: string) {
  const text = content
    .split("\n")
    .filter((line) => !readMetadataLine(line))
    .join("\n");
  return {
    metadata: parseMetadata(content),
    chordpro: normalizeWhitespace(replaceRepetitions(text)),
  };
}
