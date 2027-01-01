import * as React from "react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useLingui } from "@lingui/react/macro";

import { to_ascii } from "src/lib/song-ids";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "~/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";

const normalize = (text: string) => to_ascii(text).trim().toLowerCase();

interface SelectOrEditListProps extends Pick<React.ComponentProps<"button">,
  "id" | "disabled" | "aria-label" | "aria-invalid" | "aria-required" | "aria-describedby"> {
  options: string[];
  /** The text shown for an option. Searching finds both the text and the option itself. */
  getLabel?: (option: string) => string;
  value?: string;
  onValueChange?: (value: string) => void;
  placeholderCollapsed?: string;
  placeholderSearch?: string;
  noOptionsFoundText?: string;
  addNewText?: string;
  className?: string;
}

export default function SelectOrEditList({
  options: initialOptions,
  getLabel = (option) => option,
  value,
  onValueChange,
  placeholderCollapsed,
  placeholderSearch,
  noOptionsFoundText,
  addNewText,
  className,
  ...triggerProps
}: SelectOrEditListProps) {
  const { t } = useLingui();
  placeholderCollapsed ??= t`Select an option...`;
  placeholderSearch ??= t`Search or type new option...`;
  noOptionsFoundText ??= t`No options found.`;
  addNewText ??= t`Add new option`;
  const [open, setOpen] = React.useState(false);
  const [options, setOptions] = React.useState(initialOptions);
  const [searchValue, setSearchValue] = React.useState("");

  const handleSelect = (selectedValue: string) => {
    if (selectedValue === value) {
      onValueChange?.("");
    } else {
      onValueChange?.(selectedValue);
    }
    setOpen(false);
    setSearchValue("");
  };

  const handleAddNew = () => {
    const newOption = searchValue.trim();
    setOptions((prev) => [...prev, newOption]);
    onValueChange?.(newOption);
    setOpen(false);
    setSearchValue("");
  };

  const query = normalize(searchValue);
  const searchTexts = (option: string) => [option, getLabel(option)].map(normalize);
  const filteredOptions = options.filter((option) =>
    searchTexts(option).some((text) => text.includes(query))
  );

  const showAddNew =
    query && !options.some((option) => searchTexts(option).includes(query));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          {...triggerProps}
          aria-expanded={open}
          className={cn("w-full justify-between focus:outline-none", className)}
        >
          {value ? getLabel(value) : placeholderCollapsed}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-30" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-full p-0">
        {/* The options are filtered above. */}
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={placeholderSearch}
            value={searchValue}
            onValueChange={setSearchValue}
            className="focus:outline-none focus:ring-0"
          />
          <CommandList>
            {filteredOptions.length === 0 && !showAddNew && (
              <CommandEmpty>{noOptionsFoundText}</CommandEmpty>
            )}

            {filteredOptions.length > 0 && (
              <CommandGroup>
                {filteredOptions.map((option) => (
                  <CommandItem
                    key={option}
                    value={option}
                    onSelect={() => handleSelect(option)}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        value === option ? "opacity-100" : "opacity-0"
                      )}
                    />
                    {getLabel(option)}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {showAddNew && (
              <CommandGroup>
                <CommandItem onSelect={handleAddNew}>
                  <Plus className="mr-2 h-4 w-4" />
                  {addNewText}: "{searchValue}"
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
