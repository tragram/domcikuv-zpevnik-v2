import type { I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Languages } from "lucide-react";
import type { JSX } from "react";
import { songLanguageName } from "~/lib/i18n";
import LanguageFlag from "~/components/LanguageFlag";
import { RichItem } from "~/components/RichDropdown";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { LanguageCount, SongLanguage } from "~/types/types";

export const RARE_LANGUAGE_THRESHOLD = 3;

interface LanguageChoice {
  text: string;
  value: SongLanguage;
}

interface LanguageFilterProps {
  languages: LanguageCount;
  selectedLanguage: SongLanguage;
  setSelectedLanguage: (language: SongLanguage) => void;
  iconOnly: boolean;
}

const createLanguageChoices = (
  i18n: I18n,
  languages: LanguageCount,
  selectedLanguage: SongLanguage,
  setSelectedLanguage: (language: SongLanguage) => void,
): JSX.Element[] => {
  const otherLabel = i18n._(msg`Other`);
  const commonLanguages = Object.entries(languages)
    .filter(([_, count]) => count >= RARE_LANGUAGE_THRESHOLD)
    .map(([language]) => ({
      text: songLanguageName(language) ?? otherLabel,
      value: language as SongLanguage,
    }));

  const rareLanguages = Object.entries(languages)
    .filter(([_, count]) => count < RARE_LANGUAGE_THRESHOLD)
    .map(([language]) => language);

  const languageChoices: LanguageChoice[] = commonLanguages;

  languageChoices.sort((a, b) => {
    if (a.value === "other") return 1;
    if (b.value === "other") return -1;
    return a.text.localeCompare(b.text, i18n.locale);
  });

  languageChoices.unshift({ text: i18n._(msg`All`), value: "all" });

  if (
    rareLanguages.length > 0 &&
    !languageChoices.map((lc) => lc.value).includes("other")
  ) {
    languageChoices.push({ text: otherLabel, value: "other" });
  }

  return languageChoices.map((choice) => (
    <DropdownMenuCheckboxItem
      key={choice.value}
      onSelect={(e) => e.preventDefault()}
      checked={selectedLanguage === choice.value}
      onClick={() => setSelectedLanguage(choice.value)}
      className="py-1"
    >
      <RichItem.Shell className="gap-2">
        <div className="flex-shrink-0 flex items-center justify-center w-5">
          <LanguageFlag language={choice.value} />
        </div>
        <RichItem.Body title={choice.text} titleClass="font-normal" />
      </RichItem.Shell>
    </DropdownMenuCheckboxItem>
  ));
};

export const LanguageFilter = ({
  languages,
  selectedLanguage,
  setSelectedLanguage,
  iconOnly,
}: LanguageFilterProps): JSX.Element => {
  const { t, i18n } = useLingui();
  const active = selectedLanguage !== "all";

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="circular"
              isActive={active}
              className="outline-0 rounded-r-none font-bold shadow-none"
            >
              <Languages />
              {!iconOnly && <Trans>Languages</Trans>}
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p><Trans>Languages</Trans></p>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent aria-label={t`Language choices`} sideOffset={16}>
        <DropdownMenuLabel><Trans>Select languages</Trans></DropdownMenuLabel>
        <DropdownMenuSeparator />
        {createLanguageChoices(
          i18n,
          languages,
          selectedLanguage,
          setSelectedLanguage,
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export const LanguageFilterDropdownSection = (
  i18n: I18n,
  languages: LanguageCount,
  selectedLanguage: SongLanguage,
  setSelectedLanguage: (language: SongLanguage) => void,
): JSX.Element => {
  return (
    <>
      <DropdownMenuLabel><Trans>Select languages</Trans></DropdownMenuLabel>
      <DropdownMenuSeparator />
      {createLanguageChoices(i18n, languages, selectedLanguage, setSelectedLanguage)}
    </>
  );
};
