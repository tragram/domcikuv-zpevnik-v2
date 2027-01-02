import { Trans, useLingui } from "@lingui/react/macro";
import { Button, controlFrame } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils";
import { Search as SearchIcon, XIcon } from "lucide-react";
import { useRef } from "react";
import { useQueryStore } from "../searchStore";

// On a narrow phone, the field has only the space that the other buttons leave. While it is
// used, it covers them (as far as the padding of the toolbar). Left: one button before it;
// right: four after it. Opaque then, and the shadow hides their frames.
const narrowClassName = cn(
  "max-[400px]:absolute max-[400px]:top-2 max-[400px]:h-10 max-[400px]:left-14 max-[400px]:right-50 max-[400px]:z-50",
  "max-[400px]:focus-within:inset-x-2 max-[400px]:focus-within:bg-primary max-[400px]:dark:focus-within:bg-card max-[400px]:hc:focus-within:bg-card",
  "max-[400px]:dark:focus-within:shadow-[0_0_0_2px_var(--card)]",
);

const isNarrow = () => window.matchMedia("(width < 400px)").matches;

function SearchBar() {
  const { t } = useLingui();
  const input = useRef<HTMLInputElement>(null);
  const { query, setQuery } = useQueryStore();

  // Gives the space back to the other buttons, and closes the keyboard.
  const leaveIfNarrow = () => {
    if (isNarrow()) input.current?.blur();
  };

  return (
    <div className="h-full min-w-0 flex-1">
      <div
        className={cn(
          "group relative flex h-full items-center text-control-foreground/80 dark:text-control-foreground/30 dark:hc:text-muted-foreground transition-all duration-300 ease-in-out rounded-full",
          narrowClassName,
          controlFrame,
          "not-dark:not-hc:has-[input:focus-visible]:outline-4 not-dark:not-hc:has-[input:focus-visible]:-outline-offset-1 not-dark:not-hc:has-[input:focus-visible]:outline-brand",
        )}
      >
        <Input
          ref={input}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") leaveIfNarrow();
          }}
          value={query}
          placeholder={t`Search...`}
          aria-label={t`Search...`}
          enterKeyHint="search"
          id="search"
          className={cn(
            "pl-10 pr-7 min-[400px]:text-sm h-[40px] font-medium placeholder:font-normal border-none rounded-full peer bg-control dark:bg-control text-control-foreground placeholder:text-control-foreground/80 dark:placeholder:text-control-foreground/30 dark:hc:placeholder:text-muted-foreground not-dark:not-hc:focus-visible:ring-0",
            // The smallest phones have room only for the icon.
            "max-[400px]:not-focus:pr-2 max-[400px]:placeholder:text-sm max-[375px]:not-focus:placeholder:text-transparent!",
          )}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn(
            "absolute right-1 top-1/2 transition-all duration-300 ease-in-out -translate-y-1/2 h-7 w-7 bg-transparent text-control-foreground hover:bg-transparent hover:scale-125",
            query ? "scale-100" : "scale-0",
            "max-[400px]:not-group-focus-within:hidden",
          )}
          // Otherwise the field would lose focus and shrink from under the finger.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            setQuery("");
            leaveIfNarrow();
          }}
        >
          <XIcon className="h-4 w-4" />
          <span className="sr-only"><Trans>Clear</Trans></span>
        </Button>
        <div
          className={cn(
            "absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none peer-focus:scale-110 peer-focus:text-control-foreground not-dark:not-hc:peer-focus:text-brand duration-300 ease-in-out transform",
            query ? "scale-110 text-control-foreground not-dark:not-hc:text-brand" : "",
          )}
        >
          <SearchIcon className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}

export default SearchBar;
