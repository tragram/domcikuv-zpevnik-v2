import { useDeferredValue, useMemo, useRef } from "react";
import { ChevronDown, Lightbulb } from "lucide-react";
import { Plural, Trans } from "@lingui/react/macro";
import useLocalStorageState from "use-local-storage-state";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { findSuggestions, type SheetSuggestion, type SuggestionId } from "../sheet-suggestions";

const MESSAGES: Record<SuggestionId, React.ReactNode> = {
  unknownChords: <Trans>Unknown chords</Trans>,
  chords: <Trans>Chords inside a syllable instead of at its start</Trans>,
  repeats: <Trans>Repeats written without the signs 𝄆 𝄇</Trans>,
  labels: <Trans>Section labels that are not needed</Trans>,
  commas: <Trans>Missing space after a comma</Trans>,
  strumming: <Trans>Looks like strumming: it is only drawn in a strumming block</Trans>,
  recalls: <Trans>Same section written out again: a recall is enough</Trans>,
  interludes: <Trans>Lyrics in an interlude: another type of section may fit better</Trans>,
  longLines: <Trans>Long lines: they make all the letters small on a phone</Trans>,
  halves: <Trans>Long section: an empty line in the middle makes it easier to read</Trans>,
};

interface SheetSuggestionsProps {
  content: string;
  /** The syllables depend on it. */
  language?: string;
  disabled: boolean;
  /** Lines are counted from zero. */
  onShowLine: (line: number) => void;
  onFix: (fix: NonNullable<SheetSuggestion["fix"]>) => void;
}

/** Hints about the sheet under the text. They never stop anyone from saving. */
export const SheetSuggestions = ({ content, language, disabled, onShowLine, onFix }: SheetSuggestionsProps) => {
  const deferredContent = useDeferredValue(content);
  const suggestions = useMemo(() => findSuggestions(deferredContent, language), [deferredContent, language]);
  const [isOpen, setIsOpen] = useLocalStorageState("editor/suggestions-open", { defaultValue: false });
  const lastShown = useRef<{ id: SuggestionId; line: number } | null>(null);

  if (suggestions.length === 0) return null;

  /** Another click shows the next place. */
  const showNext = ({ id, lines }: SheetSuggestion) => {
    const last = lastShown.current?.id === id ? lastShown.current.line : -1;
    const line = lines.find((candidate) => candidate > last) ?? lines[0];
    lastShown.current = { id, line };
    onShowLine(line);
  };

  return (
    <div className="flex shrink-0 flex-col border-t border-border text-xs md:max-h-1/2">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full shrink-0 items-center gap-1.5 px-4 py-2 text-muted-foreground hover:text-foreground"
      >
        <Lightbulb className="size-3.5 shrink-0 text-primary" aria-hidden />
        <Plural value={suggestions.length} one="# suggestion for the sheet" other="# suggestions for the sheet" />
        <ChevronDown className={cn("ml-auto size-3.5 transition-transform", !isOpen && "rotate-180")} aria-hidden />
      </button>
      {isOpen && (
        <ul className="min-h-0 space-y-1 overflow-y-auto px-4 pb-2">
          {suggestions.map((suggestion) => (
            <li key={suggestion.id} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => showNext(suggestion)}
                className="min-w-0 flex-1 py-1 text-left underline-offset-2 hover:underline"
              >
                {MESSAGES[suggestion.id]}{" "}
                <span className="whitespace-nowrap text-muted-foreground">({suggestion.lines.length}×)</span>
              </button>
              {suggestion.fix && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  disabled={disabled}
                  onClick={() => suggestion.fix && onFix(suggestion.fix)}
                >
                  <Trans>Fix</Trans>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
