import React from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Button } from "~/components/ui/button";
import { HelpCircle } from "lucide-react";
import Markdown from "react-markdown";
import type { Locale } from "~/lib/i18n";
import helpEn from "./help.en.md?raw";
import helpCs from "./help.cs.md?raw";

// Long-form help lives in one Markdown file per UI language rather than in
// the message catalogs: translators edit it as a whole document.
const helpTexts: Record<Locale, string> = { en: helpEn, cs: helpCs };

interface EditorHelpProps {
  markdownContent?: string;
}

const EditorHelp: React.FC<EditorHelpProps> = ({ markdownContent }) => {
  const { i18n } = useLingui();
  const content = markdownContent ?? helpTexts[i18n.locale as Locale] ?? helpEn;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="toolbar">
          <Trans>Help</Trans>
          <HelpCircle className="w-4 h-4" />
        </Button>
      </DialogTrigger>
      {/* max-h-[80vh] and overflow-y-auto ensure it remains responsive on smaller screens */}
      <DialogContent className="markdown max-w-2xl max-h-[80vh] overflow-y-auto text-[0.9em]">
        <DialogHeader>
          <DialogTitle className="sr-only"><Trans>Editor Help</Trans></DialogTitle>
        </DialogHeader>
        {/* 'prose' formats the markdown tags to look clean and legible */}
        <Markdown>{content}</Markdown>
      </DialogContent>
    </Dialog>
  );
};

export default EditorHelp;
