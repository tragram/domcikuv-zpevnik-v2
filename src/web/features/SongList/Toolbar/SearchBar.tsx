import { Trans, useLingui } from "@lingui/react/macro";
import { Button, controlFrame } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { cn } from "~/lib/utils";
import { Search as SearchIcon, XIcon } from "lucide-react";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { useQueryStore } from "../searchStore";

const ClearButton = ({
  query,
  onClear,
}: {
  query: string;
  onClear: () => void;
}) => (
  <Button
    type="button"
    variant="ghost"
    size="icon"
    className={cn(
      "absolute right-1 top-1/2 transition-all duration-300 ease-in-out -translate-y-1/2 h-7 w-7 bg-transparent text-control-foreground hover:bg-transparent hover:scale-125",
      query ? "scale-100" : "scale-0",
    )}
    onClick={onClear}
  >
    <XIcon className="h-4 w-4" />
    <span className="sr-only"><Trans>Clear</Trans></span>
  </Button>
);

function SearchBar() {
  const { t } = useLingui();
  const [isExpanded, setIsExpanded] = useState(false);
  const [_expandedWidth, setExpandedWidth] = useState(248);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const { query, setQuery } = useQueryStore();

  const search = (e: ChangeEvent<HTMLInputElement>) => {
    const newQuery = e.target.value;
    setQuery(newQuery);
  };

  useEffect(() => {
    if (isExpanded && mobileInputRef.current) {
      mobileInputRef.current.focus();
    }
  }, [isExpanded]);

  const handleToggle = () => {
    const navbar = document.getElementById("navbar");
    if (navbar) {
      setExpandedWidth(navbar.offsetWidth);
    }
    setIsExpanded(!isExpanded);
  };

  const handleClear = () => {
    setQuery("");
    setIsExpanded(false);
  };

  return (
    <>
      {/* Mobile Search */}
      <div className="flex min-[400px]:hidden items-center gap-2 h-full">
        <div
          className={cn(
            "flex transition-all duration-300 ease-in-out items-center z-50",
          )}
          style={{
            translate: isExpanded ? "calc((-100vw + 32px + 40px) / 5)" : "",
          }}
        >
          <Button
            type="button"
            variant="circular"
            size="icon"
            isActive={!isExpanded && !!query}
            className={cn(
              "z-10 transition-all duration-300 ease-in-out",
              isExpanded &&
                "rounded-r-none bg-transparent shadow-none outline-0 hover:bg-transparent",
            )}
            onClick={handleToggle}
            aria-label={isExpanded ? t`Close search` : t`Open search`}
            aria-expanded={isExpanded}
          >
            <SearchIcon
              className={cn("h-4 w-4", isExpanded && "scale-110 not-dark:not-hc:text-brand")}
            />
          </Button>
          <div
            className={cn(
              // Opaque, because it covers the other buttons and, with the shadow, their frames.
              "absolute left-0 top-0 flex h-full items-center overflow-hidden transition-[width,opacity] duration-300 ease-in-out bg-primary dark:bg-card hc:bg-card dark:shadow-[0_0_0_2px_var(--card)] rounded-full",
              controlFrame,
              "not-dark:not-hc:focus-within:outline-brand",
              isExpanded ? "opacity-100" : "opacity-0",
            )}
            style={{ width: isExpanded ? `calc(100vw - 32px)` : "0" }}
          >
            <div className="h-full w-10 shrink-0 border-r-2 border-border" aria-hidden="true" />
            <Input
              ref={mobileInputRef}
              id="search-mobile"
              onChange={search}
              value={query}
              placeholder={t`Search...`}
              className="pl-3 pr-7 text-base md:text-sm font-medium placeholder:font-normal border-none rounded-full rounded-l-none dark:bg-transparent text-control-foreground placeholder:text-control-foreground/80 dark:placeholder:text-control-foreground/30 dark:hc:placeholder:text-muted-foreground h-full focus-visible:ring-0"
            />
            <ClearButton query={query} onClear={handleClear} />
          </div>
        </div>
      </div>

      {/* Desktop Search */}
      <div
        className={cn(
          "relative hidden min-[400px]:flex h-full items-center text-control-foreground/80 dark:text-control-foreground/30 dark:hc:text-muted-foreground transition-all duration-300 ease-in-out rounded-full flex-1",
          controlFrame,
          "not-dark:not-hc:has-[input:focus-visible]:outline-4 not-dark:not-hc:has-[input:focus-visible]:-outline-offset-1 not-dark:not-hc:has-[input:focus-visible]:outline-brand",
        )}
      >
        <Input
          onChange={search}
          value={query}
          placeholder={t`Search...`}
          id="search-desktop"
          className="pl-10 pr-7 text-sm h-[40px] font-medium placeholder:font-normal border-none rounded-full peer bg-control dark:bg-control text-control-foreground placeholder:text-control-foreground/80 dark:placeholder:text-control-foreground/30 dark:hc:placeholder:text-muted-foreground not-dark:not-hc:focus-visible:ring-0"
        />
        <ClearButton query={query} onClear={handleClear} />
        <div
          className={cn(
            "absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none peer-focus:scale-110 peer-focus:text-control-foreground not-dark:not-hc:peer-focus:text-brand duration-300 ease-in-out transform",
            query ? "scale-110 text-control-foreground not-dark:not-hc:text-brand" : "",
          )}
        >
          <SearchIcon className="w-5 h-5" />
        </div>
      </div>
    </>
  );
}

export default SearchBar;
