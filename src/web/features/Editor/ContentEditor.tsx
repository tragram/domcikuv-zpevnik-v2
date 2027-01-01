import {
  Decoration,
  EditorView,
  MatchDecorator,
  ViewPlugin,
  ViewUpdate,
} from "@codemirror/view";
import CodeMirror, { ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { forwardRef, useImperativeHandle, useRef } from "react";
import { metadataDirectiveNames } from "src/lib/chordpro";
import { isConvertibleFormat } from "src/lib/chords2chordpro";
import { Trans } from "@lingui/react/macro";
import { cn } from "~/lib/utils";
import "./Editor.css";
import { AiReviewPanel, type AiEdit } from "./components/AiReviewPanel";
import { SheetSuggestions } from "./components/SheetSuggestions";
import {
  SnippetButton,
  SnippetButtonSection,
  snippets,
} from "./components/Snippets";

// --- CUSTOM CHORDPRO SYNTAX HIGHLIGHTING ---
// 1. Highlight Chords: e.g. [Am7]
const chordMatcher = new MatchDecorator({
  regexp: /\[(.*?)\]/g,
  decoration: Decoration.mark({
    class: "text-primary font-bold rounded px-0.5",
  }),
});

export const chordPlugin = ViewPlugin.fromClass(
  class {
    decorations;
    constructor(view: EditorView) {
      this.decorations = chordMatcher.createDeco(view);
    }
    update(update: ViewUpdate) {
      this.decorations = chordMatcher.updateDeco(update, this.decorations);
    }
  },
  { decorations: (v) => v.decorations },
);

// 2. Highlight Directives: e.g. {start_of_chorus}
const metadataNames = metadataDirectiveNames.join("|");
const metadataMatcher = new MatchDecorator({
  regexp: new RegExp(`\\{(?:${metadataNames})\\s*:.*?\\}`, "gi"),
  decoration: Decoration.mark({
    class: "text-muted-foreground",
  }),
});

export const metadataPlugin = ViewPlugin.fromClass(
  class {
    decorations;
    constructor(view: EditorView) {
      this.decorations = metadataMatcher.createDeco(view);
    }
    update(update: ViewUpdate) {
      this.decorations = metadataMatcher.updateDeco(update, this.decorations);
    }
  },
  { decorations: (v) => v.decorations },
);

const directiveMatcher = new MatchDecorator({
  // Uses negative lookahead to match any {...} that is NOT a metadata key
  regexp: new RegExp(`\\{(?!(?:${metadataNames})\\s*:)(.*?)\\}`, "gi"),
  decoration: Decoration.mark({
    // The background has to be translucent: CodeMirror draws the selection behind
    // the text, so an opaque one (like bg-accent in dark mode) would hide it
    class: "text-primary bg-brand/10 hc:bg-foreground/10 font-semibold",
  }),
});

export const directivePlugin = ViewPlugin.fromClass(
  class {
    decorations;
    constructor(view: EditorView) {
      this.decorations = directiveMatcher.createDeco(view);
    }
    update(update: ViewUpdate) {
      this.decorations = directiveMatcher.updateDeco(update, this.decorations);
    }
  },
  { decorations: (v) => v.decorations },
);
export const chordProExtensions = [
  chordPlugin,
  metadataPlugin,
  directivePlugin,
  EditorView.lineWrapping,
];

export const transparentTheme = EditorView.theme({
  "&": {
    backgroundColor: "transparent !important",
    height: "100%",
    color: "inherit",
  },
  ".cm-content": {
    padding: "0.5rem 0",
    fontFamily: "inherit",
    caretColor: "currentColor",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-scroller": {
    overflow: "auto",
  },
  // Makes the CodeMirror custom cursor visible by inheriting text color
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "currentColor",
  },
  // Bulletproof selection highlight
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
    {
      backgroundColor: "color-mix(in oklab, var(--primary) 30%, transparent) !important",
    },
  ".cm-selectionMatch": {
    backgroundColor: "color-mix(in oklab, var(--primary) 20%, transparent) !important",
  },
});

export interface ContentEditorRef {
  replaceContentWithUndo: (newContent: string) => void;
}

interface ContentEditorProps {
  editorContent: string;
  language?: string;
  setEditorContent: (content: string) => void;
  pendingAiEdit: AiEdit | null;
  isProcessing: boolean;
  onAcceptAiEdit: (editedContent: string) => void;
  onRejectAiEdit: () => void;
}

const ContentEditor = forwardRef<ContentEditorRef, ContentEditorProps>(
  (
    {
      editorContent,
      language,
      setEditorContent,
      pendingAiEdit,
      isProcessing,
      onAcceptAiEdit,
      onRejectAiEdit,
    },
    ref,
  ) => {
    const cmRef = useRef<ReactCodeMirrorRef>(null);

    useImperativeHandle(ref, () => ({
      replaceContentWithUndo: (newContent: string) => {
        const view = cmRef.current?.view;
        if (!view) {
          setEditorContent(newContent);
          return;
        }

        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: newContent },
          selection: { anchor: 0 },
          scrollIntoView: true,
        });
      },
    }));

    const insertSnippet = (snippetKey: keyof typeof snippets) => {
      const view = cmRef.current?.view;
      if (!view || !snippets[snippetKey]) return;

      const snippet = snippets[snippetKey];
      const selection = view.state.selection.main;
      const selectedText = view.state.sliceDoc(selection.from, selection.to);

      const textToInsert = snippet.template(selectedText ?? "");

      const finalCursorPos = selectedText
        ? selection.from + textToInsert.length
        : selection.from + snippet.cursorOffset;

      view.dispatch({
        changes: {
          from: selection.from,
          to: selection.to,
          insert: textToInsert,
        },
        selection: { anchor: finalCursorPos },
        scrollIntoView: true,
      });

      view.focus();
    };

    const showLine = (index: number) => {
      const view = cmRef.current?.view;
      if (!view || index >= view.state.doc.lines) return;
      const line = view.state.doc.line(index + 1);
      view.dispatch({
        selection: { anchor: line.from, head: line.to },
        effects: EditorView.scrollIntoView(line.from, { y: "center" }),
      });
      view.focus();
    };

    /** Replaces only the part that differs, so that the text doesn't jump away. */
    const applyFix = (fix: (chordpro: string) => string) => {
      const view = cmRef.current?.view;
      if (!view) return;
      const before = view.state.doc.toString();
      const after = fix(before);
      if (after === before) return;
      const shorter = Math.min(before.length, after.length);
      let start = 0;
      while (start < shorter && before[start] === after[start]) start++;
      let end = 0;
      while (end < shorter - start && before.at(-1 - end) === after.at(-1 - end)) end++;
      view.dispatch({
        changes: { from: start, to: before.length - end, insert: after.slice(start, after.length - end) },
      });
    };

    return (
      <div className="flex flex-col h-full min-h-0">
        {pendingAiEdit && (
          <AiReviewPanel
            edit={pendingAiEdit}
            onAccept={onAcceptAiEdit}
            onReject={onRejectAiEdit}
          />
        )}

        <div className="flex flex-col h-full min-w-0 w-full">
          <div className="w-full flex flex-wrap gap-1 border-b-4 md:border-b-8 border-primary mt-1 md:mt-0">
            <SnippetButtonSection label={<Trans>Environments</Trans>}>
              <SnippetButton snippetKey="verse_env" onInsert={insertSnippet} />
              <SnippetButton snippetKey="bridge_env" onInsert={insertSnippet} />
              <SnippetButton snippetKey="chorus_env" onInsert={insertSnippet} />
              <SnippetButton
                snippetKey="interlude_env"
                onInsert={insertSnippet}
              />
              <SnippetButton snippetKey="tab_env" onInsert={insertSnippet} />
              <SnippetButton snippetKey="strumming_env" onInsert={insertSnippet} />
            </SnippetButtonSection>
            <SnippetButtonSection label={<Trans>Recalls</Trans>}>
              <SnippetButton
                snippetKey="verse_recall"
                onInsert={insertSnippet}
              />
              <SnippetButton
                snippetKey="bridge_recall"
                onInsert={insertSnippet}
              />
              <SnippetButton
                snippetKey="chorus_recall"
                onInsert={insertSnippet}
              />
              <SnippetButton
                snippetKey="interlude_recall"
                onInsert={insertSnippet}
              />
            </SnippetButtonSection>
            <SnippetButtonSection label={<Trans>Variants</Trans>}>
              <SnippetButton
                snippetKey="prepend_content"
                onInsert={insertSnippet}
              />
              <SnippetButton
                snippetKey="replace_first_line"
                onInsert={insertSnippet}
              />
              <SnippetButton
                snippetKey="replace_last_line"
                onInsert={insertSnippet}
              />
              <SnippetButton
                snippetKey="append_content"
                onInsert={insertSnippet}
              />
            </SnippetButtonSection>
            <SnippetButtonSection label={<Trans>Misc</Trans>}>
              <SnippetButton snippetKey="comment" onInsert={insertSnippet} />
              <SnippetButton snippetKey="repetition" onInsert={insertSnippet} />
              <SnippetButton snippetKey="chords" onInsert={insertSnippet} />
            </SnippetButtonSection>
          </div>

          <div
            className={cn(
              "flex-grow overflow-hidden bg-transparent main-container",
              isConvertibleFormat(editorContent) ? "font-mono" : "font-normal",
            )}
          >
            <CodeMirror
              ref={cmRef}
              value={editorContent}
              onChange={(value) => setEditorContent(value)}
              readOnly={isProcessing}
              theme={transparentTheme}
              extensions={chordProExtensions}
              basicSetup={{
                lineNumbers: false,
                foldGutter: false,
                highlightActiveLine: false,
                highlightSelectionMatches: true,
              }}
              className="h-full w-full outline-none text-base"
            />
          </div>
          <SheetSuggestions
            content={editorContent}
            language={language}
            disabled={isProcessing}
            onShowLine={showLine}
            onFix={applyFix}
          />
        </div>
      </div>
    );
  },
);

ContentEditor.displayName = "ContentEditor";

export default ContentEditor;
