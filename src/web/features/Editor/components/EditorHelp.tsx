import React from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "~/components/ui/accordion";
import { Button } from "~/components/ui/button";
import { HelpCircle } from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useIsMobile } from "~/hooks/use-mobile";
import type { Locale } from "~/lib/i18n";
import helpEn from "./help.en.md?raw";
import helpCs from "./help.cs.md?raw";
import { type HelpSection, parseHelpSections } from "./help-sections";
import "./EditorHelp.css";

// One Markdown file per UI language, edited whole by translators
const helpTexts: Record<Locale, string> = { en: helpEn, cs: helpCs };

const remarkPlugins = [remarkGfm];
const md = (text: string) => <Markdown remarkPlugins={remarkPlugins}>{text}</Markdown>;

// A section, preceded by its group's heading and intro if it opens the group
const HelpBlock: React.FC<{ section: HelpSection; children: React.ReactNode }> = ({
  section,
  children,
}) => (
  <div className="help-block">
    {section.groupTitle && <h1>{section.groupTitle}</h1>}
    {section.groupIntro && md(section.groupIntro)}
    {children}
  </div>
);

// Wider screens: everything at once, in as many columns as fit (CSS columns,
// see EditorHelp.css); the dialog scrolls if it is still too tall.
// Phones: collapsible sections, only the first open.
const HelpBody: React.FC<{ content: string; collapsible: boolean }> = ({ content, collapsible }) => {
  const sections = parseHelpSections(content);
  if (!collapsible) {
    return (
      <div className="help-columns">
        {sections.map((section) => (
          <HelpBlock key={section.key} section={section}>
            <h2>{section.title}</h2>
            {md(section.body)}
          </HelpBlock>
        ))}
      </div>
    );
  }
  return (
    <Accordion type="multiple" defaultValue={sections.slice(0, 1).map((s) => s.key)}>
      {sections.map((section) => (
        <HelpBlock key={section.key} section={section}>
          <AccordionItem value={section.key}>
            <AccordionTrigger className="py-2.5 text-base font-semibold">{section.title}</AccordionTrigger>
            <AccordionContent>{md(section.body)}</AccordionContent>
          </AccordionItem>
        </HelpBlock>
      ))}
    </Accordion>
  );
};

const EditorHelp: React.FC<{ markdownContent?: string }> = ({ markdownContent }) => {
  const { i18n } = useLingui();
  const isMobile = useIsMobile();
  const content = markdownContent ?? helpTexts[i18n.locale as Locale] ?? helpEn;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="toolbar">
          <Trans>Help</Trans>
          <HelpCircle className="w-4 h-4" />
        </Button>
      </DialogTrigger>
      {/* Full screen on phones, at the same 768px as useIsMobile (not this
          project's md, which is 810px); elsewhere up to most of the screen.
          max-w-none! must beat DialogContent's own sm:max-w-lg (sm is 500px). */}
      <DialogContent className="editor-help max-[768px]:h-dvh max-[768px]:max-h-dvh max-[768px]:max-w-none! max-[768px]:rounded-none max-[768px]:border-0 min-[768px]:max-w-[min(110rem,calc(100%-4rem))] max-h-[92dvh] overflow-y-auto text-[0.9em]">
        <DialogHeader>
          <DialogTitle className="sr-only"><Trans>Editor Help</Trans></DialogTitle>
        </DialogHeader>
        <HelpBody content={content} collapsible={isMobile} />
      </DialogContent>
    </Dialog>
  );
};

export default EditorHelp;
