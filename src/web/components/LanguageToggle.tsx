import { useLingui } from "@lingui/react/macro";
import { Languages } from "lucide-react";
import { localeNames, setLocale, switchToPrompts, type Locale } from "~/lib/i18n";
import { CompactItem } from "./RichDropdown";
import { Button } from "./ui/button";
import { DropdownMenuItem } from "./ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

// UI language switcher (not to be confused with LanguageFlag, a song's language).

function useLocaleSwitch() {
  const { i18n } = useLingui();
  const current = i18n.locale as Locale;
  const next: Locale = current === "cs" ? "en" : "cs";
  return { current, next, switchLocale: () => setLocale(next) };
}

/** Toolbar button: one click switches language. */
export function LanguageToggle() {
  const { current, next, switchLocale } = useLocaleSwitch();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="circular"
          size="icon"
          type="button"
          onClick={switchLocale}
          aria-label={switchToPrompts[next]}
          lang={next}
        >
          {/* Keyed by locale: the icon remounts on a switch and replays the spin-in. */}
          <Languages
            key={current}
            aria-hidden
            className="motion-safe:animate-in motion-safe:spin-in-180 motion-safe:zoom-in-50 motion-safe:duration-300"
          />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        <p lang={next}>{switchToPrompts[next]}</p>
      </TooltipContent>
    </Tooltip>
  );
}

export function DropdownLanguageToggle() {
  const { current, next, switchLocale } = useLocaleSwitch();
  return (
    <DropdownMenuItem
      onSelect={(event) => {
        event.preventDefault();
        switchLocale();
      }}
      className="cursor-pointer w-full"
    >
      <CompactItem.Shell>
        <CompactItem.Icon><Languages /></CompactItem.Icon>
        <CompactItem.Body title={localeNames[current]} subtitle={<span lang={next}>{switchToPrompts[next]}</span>} />
      </CompactItem.Shell>
    </DropdownMenuItem>
  );
}
