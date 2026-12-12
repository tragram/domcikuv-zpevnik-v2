import { useMemo } from "react";
import type { MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { EditorState } from "~/types/types";
import { editorSubmitSchema } from "src/lib/contracts/editor-schema";

// The schema is shared with the worker (no Lingui there), so its English
// messages are mapped to catalog entries here. A new schema message that is
// missing from this map is shown in English.
const schemaMessages: Record<string, MessageDescriptor> = {
  "Title is required": msg`Title is required`,
  "Artist is required": msg`Artist is required`,
  "Language is required": msg`Language is required`,
  "ChordPro content is required": msg`ChordPro content is required`,
  "Invalid key format (e.g., C, C#, Dm, Ami)": msg`Invalid key format (e.g., C, C#, Dm, Ami)`,
  "Capo must be a valid whole number": msg`Capo must be a valid whole number`,
  "Range must be in format: c1-g2": msg`Range must be in format: c1-g2`,
  "Invalid YouTube URL or video id": msg`Invalid YouTube URL or video id`,
};

export function localizeSchemaMessage(message: string, translate: (descriptor: MessageDescriptor) => string): string {
  const known = schemaMessages[message];
  if (known) return translate(known);
  const maximum = /^Maximum (\d+) characters$/.exec(message);
  if (maximum) {
    const limit = Number(maximum[1]);
    return plural(limit, { one: "Maximum # character", other: "Maximum # characters" });
  }
  return message;
}

export const useEditorValidation = (editorState: EditorState) => {
  // `_` changes identity when the locale changes, re-running validation.
  const { _ } = useLingui();
  return useMemo(() => {
    // 1. Let Zod parse the state
    const result = editorSubmitSchema.safeParse(editorState);

    const fieldErrors: Partial<Record<keyof EditorState, string>> = {};
    const globalErrors: string[] = [];

    // 2. If validation fails, map the Zod issues to our UI
    if (!result.success) {
      result.error.issues.forEach((issue) => {
        // issue.path[0] will be 'title', 'artist', etc.
        const field = issue.path[0] as keyof EditorState;
        const message = localizeSchemaMessage(issue.message, (descriptor) => _(descriptor));

        // Assign the error to the specific field for the red border
        fieldErrors[field] = message;

        // Add to global errors for the toolbar (preventing duplicates)
        if (!globalErrors.includes(message)) {
          globalErrors.push(message);
        }
      });
    }

    return {
      isValid: result.success,
      validationErrors: globalErrors,
      fieldErrors,
    };
  }, [editorState, _]);
};
