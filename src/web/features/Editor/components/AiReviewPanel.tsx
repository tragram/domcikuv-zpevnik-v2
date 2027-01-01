import React, { useDeferredValue, useMemo, useState } from "react";
import { Check, X, Sparkles, AlertTriangle } from "lucide-react";
import { Trans } from "@lingui/react/macro";
import { Button } from "~/components/ui/button";

// Import both the standard editor and the merge wrapper
import CodeMirror from "@uiw/react-codemirror";
import CodeMirrorMerge from "react-codemirror-merge";

// Import the unified view extension directly from the core package
import { unifiedMergeView } from "@codemirror/merge";
import { EditorView } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import type { SheetReview } from "src/lib/contracts/autofill";
import { chordProExtensions, transparentTheme } from "../ContentEditor";
import { checkSheetReview } from "../sheet-review";

const { Original, Modified } = CodeMirrorMerge;

export interface AiEdit {
  originalContent: string;
  newContent: string;
  /** Only when the AI tidied up the whole sheet, not for filled in chords. */
  notes?: SheetReview["notes"];
  language?: string;
}

const SheetFindings = ({ original, result, notes, language }: {
  original: string;
  result: string;
  language?: string;
  notes: SheetReview["notes"];
}) => {
  const deferredResult = useDeferredValue(result);
  const checks = useMemo(() => checkSheetReview(original, deferredResult, language), [original, deferredResult, language]);
  const problems = [
    { id: "missing", title: <Trans>Text missing or moved</Trans>, items: checks.missingText },
    { id: "new", title: <Trans>Text that was not there</Trans>, items: checks.newText },
    { id: "repeated", title: <Trans>Text sung more times than before</Trans>, items: checks.repeatedText },
    { id: "chords", title: <Trans>Changed or moved chords</Trans>, items: checks.changedChords },
    { id: "unreadable", title: <Trans>Unknown chords</Trans>, items: checks.unreadableChords },
    { id: "warnings", title: <Trans>New warnings in the song</Trans>, items: checks.warnings },
  ].filter(({ items }) => items.length > 0);

  return (
    <div className="max-h-[25vh] space-y-2 overflow-y-auto text-xs">
      {problems.length === 0 ? (
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <Check className="size-3.5 shrink-0" />
          <Trans>All the original words and chords are still in their places.</Trans>
        </p>
      ) : (
        <div className="space-y-1.5 rounded-md border border-warning/30 bg-warning/10 px-2.5 py-2">
          {problems.map(({ id, title, items }) => (
            <div key={id}>
              <p className="flex items-center gap-1.5 font-medium text-warning">
                <AlertTriangle className="size-3.5 shrink-0" />
                {title}
              </p>
              <ul className="list-disc pl-8">
                {items.map((item) => <li key={item} className="whitespace-pre-wrap">{item}</li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
      {notes.length > 0 && (
        <div className="rounded-md border border-border bg-background px-2.5 py-2">
          <p className="font-medium"><Trans>Notes from the AI</Trans></p>
          <ul className="list-disc space-y-1 pl-5">
            {notes.map(({ quote, message }, index) => (
              <li key={index}>
                {message}
                {quote && <span className="block whitespace-pre-wrap text-muted-foreground">{quote}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export interface AiReviewPanelProps {
  edit: AiEdit;
  onAccept: (editedContent: string) => void;
  onReject: () => void;
}

export const AiReviewPanel: React.FC<AiReviewPanelProps> = ({
  edit: { originalContent, newContent, notes, language },
  onAccept,
  onReject,
}) => {
  const [editedContent, setEditedContent] = useState(newContent);

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-overlay backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="flex flex-col bg-background border-2 border-primary rounded-lg shadow-2xl w-full max-w-6xl h-full max-h-[90vh] overflow-hidden animate-in slide-in-from-bottom-4 duration-300">
        {/* ── Explanation banner ───────────────────────────────────────── */}
        <div className="shrink-0 border-b border-border bg-muted px-4 py-3 space-y-2">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary shrink-0" />
            <span className="font-semibold text-sm">
              {notes ? <Trans>Review the Tidied Sheet</Trans> : <Trans>Review Autofilled Chords</Trans>}
            </span>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {notes ? (
              <Trans>
                AI has prepared the sheet for approval. You can edit the result
                below. Nothing is saved until you approve or submit the song.
              </Trans>
            ) : <Trans>
              AI has filled in chords for sections that were missing them. Edit
              the result in the text area below — the diff updates live so you can
              spot any unintended changes to lyrics or existing chords.
            </Trans>}
          </p>
          {notes ? (
            <SheetFindings original={originalContent} result={editedContent} notes={notes} language={language} />
          ) : <div className="flex items-start gap-1.5 rounded-md bg-warning/10 border border-warning/30 px-2.5 py-2 text-xs text-warning">
            <AlertTriangle className="size-3.5 shrink-0 mt-0.5" />
            <span>
              <Trans>
                <strong>Check carefully:</strong> AI occasionally rewrites a word
                or moves a chord. Red highlights in the diff mean something was
                removed — make sure it’s only chord syntax, not lyrics.
              </Trans>
            </span>
          </div>}
        </div>

        {/* ── DESKTOP: Side-by-Side Merge View ─────────────────────────── */}
        <div className="hidden md:flex flex-col flex-1 min-h-0 bg-background">
          <div className="flex items-center divide-x divide-border border-b border-border bg-muted shrink-0">
            {/* Headers swapped: Original is now on the left */}
            <div className="w-1/2 px-3 py-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                <Trans>Original content</Trans>
              </span>
            </div>
            <div className="flex items-center justify-between w-1/2 px-3 py-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                {notes ? <Trans>Tidied result</Trans> : <Trans>Autofilled result</Trans>}{" "}
                <span className="ml-1.5 font-normal">
                  <Trans>(editable)</Trans>
                </span>
              </span>
              <button
                onClick={() => setEditedContent(newContent)}
                className="text-[10px] text-muted-foreground hover:text-foreground transition-colors underline underline-offset-2"
              >
                <Trans>Reset</Trans>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden font-mono text-xs [&_.cm-mergeView]:h-full [&_.cm-editor]:h-full [&_.cm-scroller]:overflow-auto">
            {/* Removed orientation prop to default to Original -> Modified */}
            <CodeMirrorMerge
              theme={transparentTheme}
              className="h-full"
              // The wrapper recreates the merge view by default whenever its
              // controlled value changes. That recreation omits its change
              // listener, so only the first review edit reaches React state.
              destroyRerender={false}
            >
              <Original
                value={originalContent}
                extensions={[
                  ...chordProExtensions,
                  EditorView.editable.of(false),
                  EditorState.readOnly.of(true),
                ]}
              />
              <Modified
                value={editedContent}
                onChange={setEditedContent}
                extensions={chordProExtensions}
              />
            </CodeMirrorMerge>
          </div>
        </div>

        {/* ── MOBILE: Unified / Inline Diff View ───────────────────────── */}
        <div className="flex md:hidden flex-col flex-1 min-h-0 bg-background">
          <div className="flex items-center justify-between border-b border-border bg-muted shrink-0 px-3 py-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              <Trans>Inline diff</Trans>{" "}
              <span className="ml-1.5 font-normal"><Trans>(editable)</Trans></span>
            </span>
            <button
              onClick={() => setEditedContent(newContent)}
              className="text-[10px] text-muted-foreground hover:text-foreground transition-colors underline underline-offset-2"
            >
              <Trans>Reset</Trans>
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-hidden font-mono text-xs">
            {/* Standard CodeMirror but with the unifiedMergeView extension */}
            <CodeMirror
              value={editedContent}
              onChange={setEditedContent}
              theme={transparentTheme}
              extensions={[
                ...chordProExtensions,
                unifiedMergeView({
                  original: originalContent,
                }),
              ]}
              className="h-full w-full outline-none [&_.cm-editor]:h-full [&_.cm-scroller]:overflow-auto"
            />
          </div>
        </div>

        {/* ── Actions ──────────────────────────────────────────────────── */}
        <div className="shrink-0 flex items-center justify-end gap-2 px-4 py-3 border-t border-border bg-muted">
          <Button
            variant="outline"
            size="sm"
            onClick={onReject}
            className="gap-1.5"
          >
            <X className="size-3.5" />
            <Trans>Discard</Trans>
          </Button>
          <Button
            size="sm"
            onClick={() => onAccept(editedContent)}
            className="gap-1.5"
          >
            <Check className="size-3.5" />
            <Trans>Accept</Trans>
          </Button>
        </div>
      </div>
    </div>
  );
};
