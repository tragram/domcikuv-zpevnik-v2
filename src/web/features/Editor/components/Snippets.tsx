import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { cn } from "~/lib/utils";

export const snippets = {
  chorus_env: {
    name: msg`Chorus`,
    letter: "C",
    template: (selection?: string) =>
      selection
        ? `{start_of_chorus}\n${selection}\n{end_of_chorus}`
        : `{start_of_chorus}\n\n{end_of_chorus}\n`,
    cursorOffset: "{start_of_chorus}\n".length,
  },
  verse_env: {
    name: msg`Verse`,
    letter: "V",
    template: (selection?: string) =>
      selection
        ? `{start_of_verse}\n${selection}\n{end_of_verse}`
        : `{start_of_verse}\n\n{end_of_verse}\n`,
    cursorOffset: "{start_of_verse}\n".length,
  },
  bridge_env: {
    name: msg`Bridge`,
    letter: "B",
    template: (selection?: string) =>
      selection
        ? `{start_of_bridge}\n${selection}\n{end_of_bridge}`
        : `{start_of_bridge}\n\n{end_of_bridge}\n`,
    cursorOffset: "{start_of_bridge}\n".length,
  },
  interlude_env: {
    name: msg`Interlude`,
    letter: "I",
    template: (selection?: string) =>
      selection
        ? `{start_of_interlude}\n${selection}\n{end_of_interlude}`
        : `{start_of_interlude}\n\n{end_of_interlude}\n`,
    cursorOffset: "{start_of_interlude}\n".length,
  },
  tab_env: {
    name: msg`Tabs`,
    letter: "T",
    template: (selection?: string) =>
      selection
        ? `{start_of_tab}\n${selection}\n{end_of_tab}`
        : `{start_of_tab}\n\n{end_of_tab}\n`,
    cursorOffset: "{start_of_tab}\n".length,
  },
  strumming_env: {
    name: msg`Strumming`,
    letter: "S",
    template: (selection?: string) =>
      selection
        ? `{start_of_strumming}\n${selection}\n{end_of_strumming}`
        : `{start_of_strumming}\n\n{end_of_strumming}\n`,
    cursorOffset: "{start_of_strumming}\n".length,
  },
  chorus_recall: {
    name: msg`Chorus`,
    letter: "C",
    template: (selection?: string) => (selection ? `{chorus}` : `{chorus}\n`),
    cursorOffset: "{chorus}\n".length,
  },
  verse_recall: {
    name: msg`Verse`,
    letter: "V",
    template: (selection?: string) => (selection ? `{verse}` : `{verse}\n`),
    cursorOffset: "{verse}\n".length,
  },
  bridge_recall: {
    name: msg`Bridge`,
    letter: "B",
    template: (selection?: string) => (selection ? `{bridge}` : `{bridge}\n`),
    cursorOffset: "{bridge}\n".length,
  },
  interlude_recall: {
    name: msg`Interlude`,
    letter: "I",
    template: (selection?: string) =>
      selection ? `{interlude}` : `{interlude}\n`,
    cursorOffset: "{interlude}\n".length,
  },
  prepend_content: {
    name: msg`Variant: Prepend content`,
    letter: "P",
    template: (selection?: string) =>
      selection
        ? `{start_of_variant: prepend_content}\n${selection}\n{end_of_variant}`
        : `{start_of_variant: prepend_content}\n\n{end_of_variant}\n`,
    cursorOffset: "{start_of_variant: prepend_content}\n".length,
  },
  replace_first_line: {
    name: msg`Variant: Replace first line`,
    letter: "F",
    template: (selection?: string) =>
      selection
        ? `{start_of_variant: replace_first_line}\n${selection}\n{end_of_variant}`
        : `{start_of_variant: replace_first_line}\n\n{end_of_variant}\n`,
    cursorOffset: "{start_of_variant: replace_first_line}\n".length,
  },
  replace_last_line: {
    name: msg`Variant: Replace last line`,
    letter: "L",
    template: (selection?: string) =>
      selection
        ? `{start_of_variant: replace_last_line}\n${selection}\n{end_of_variant}`
        : `{start_of_variant: replace_last_line}\n\n{end_of_variant}\n`,
    cursorOffset: "{start_of_variant: replace_last_line}\n".length,
  },
  append_content: {
    name: msg`Variant: Append content`,
    letter: "A",
    template: (selection?: string) =>
      selection
        ? `{start_of_variant: append_content}\n${selection}\n{end_of_variant}`
        : `{start_of_variant: append_content}\n\n{end_of_variant}\n`,
    cursorOffset: "{start_of_variant: append_content}\n".length,
  },
  comment: {
    name: msg`Comment`,
    letter: "CO",
    template: (selection?: string) =>
      selection ? `{comment: ${selection}}` : `{comment: }\n`,
    cursorOffset: "{comment: ".length,
  },
  repetition: {
    name: msg`Repetition`,
    letter: "R",
    template: (selection?: string) => (selection ? `𝄆 ${selection} 𝄇` : `𝄆  𝄇`),
    cursorOffset: "𝄆 ".length,
  },
  chords: {
    name: msg`Chord`,
    letter: "CH",
    template: (selection?: string) => `[${selection}]`,
    cursorOffset: 1,
  },
};

export const SnippetButtonSection: React.FC<{
  label: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ label, className = "", children }) => {
  return (
    <div
      className={cn(
        "flex flex-col grow justify-center border-primary bg-primary p-2",
        className,
      )}
    >
      <div className="flex justify-center">{children}</div>
      <div className="text-center font-semibold text-primary-foreground text-xs">{label}</div>
    </div>
  );
};

interface SnippetButtonProps {
  snippetKey: keyof typeof snippets;
  onInsert: (key: keyof typeof snippets) => void;
  className?: string;
}

export const SnippetButton: React.FC<SnippetButtonProps> = ({
  snippetKey,
  onInsert,
  className,
}) => {
  const { i18n } = useLingui();
  const snippet = snippets[snippetKey];
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={() => onInsert(snippetKey)}
            className={cn(
              "text-base font-bold py-1 px-2 text-primary-foreground rounded-md hover:bg-primary-foreground/15 grow max-w-16",
              className,
            )}
          >
            {snippet.letter}
          </button>
        </TooltipTrigger>
        <TooltipContent>
          <p>{i18n._(snippet.name)}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
