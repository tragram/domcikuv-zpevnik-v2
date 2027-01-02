import { useId, useRef, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { cn } from "~/lib/utils";
import { EditorInfo } from "./EditorInfo";

type FieldControlProps = Pick<React.ComponentProps<"input">,
  "id" | "disabled" | "aria-invalid" | "aria-required" | "aria-describedby"> & {
  value: string;
  onValueChange: (value: string) => void;
};

interface MetadataFieldProps {
  label: string;
  /** Keeps the label for screen readers only. */
  labelHidden?: boolean;
  value?: string;
  placeholder?: string;
  description?: string;
  counter?: string;
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
  renderInput?: (props: FieldControlProps) => React.ReactNode;
  modified: boolean;
  unit?: string;
  /** Shown inside the input, before the value (e.g. "♩ ="). */
  prefix?: React.ReactNode;
  inputMode?: "numeric";
  autoFocus?: boolean;
  /** A button inside the input, after the value. */
  endButton?: React.ReactNode;
  action?: React.ReactNode;
  disabled?: boolean;
  suggestions?: string[];
}

const MetadataField: React.FC<MetadataFieldProps> = ({
  label,
  labelHidden = false,
  value,
  placeholder,
  description,
  counter,
  onChange,
  error,
  required = false,
  renderInput,
  modified,
  action,
  unit,
  prefix,
  inputMode,
  autoFocus,
  endButton,
  disabled = false,
  suggestions = [],
}) => {
  const { t } = useLingui();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const showSuggestions = !disabled && !suggestionsDismissed && suggestions.length > 0;
  const displayError = !!error;
  const describedBy = [counter && `${inputId}-counter`, displayError && `${inputId}-error`].filter(Boolean).join(" ") || undefined;

  function dismissSuggestions() {
    inputRef.current?.focus();
    setSuggestionsDismissed(true);
  }

  const controlProps = {
    id: inputId,
    value: value ?? "",
    disabled,
    "aria-invalid": displayError,
    "aria-required": required,
    "aria-describedby": describedBy,
  };
  const innerInput = renderInput ? renderInput({ ...controlProps, onValueChange: onChange }) : (
      <div className="relative min-w-0">
        <Input
          ref={inputRef}
          {...controlProps}
          type="text"
          inputMode={inputMode}
          autoFocus={autoFocus}
          placeholder={value ? undefined : placeholder ?? label}
          onFocus={() => setSuggestionsDismissed(false)}
          onChange={(e) => {
            setSuggestionsDismissed(false);
            onChange(e.target.value);
          }}
          className={cn("h-10 rounded-lg bg-card px-3 shadow-none hover:border-foreground/60 focus-visible:border-ring focus-visible:ring-2 dark:bg-card", unit || endButton ? "pr-10" : prefix == null && "@max-[12rem]:px-2", prefix != null && "pl-[2.4rem]")}
        />
        {prefix != null && <span className="pointer-events-none absolute inset-y-0 left-2 flex items-center gap-1 text-sm text-muted-foreground">{prefix}</span>}
        {unit && <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs text-muted-foreground">{unit}</span>}
        {endButton && <div className="absolute inset-y-0 right-1 flex items-center">{endButton}</div>}
      </div>
  );

  return (
    <div
      className="group/metadata-field relative w-full items-center space-y-0.5"
      onKeyDown={(event) => {
        if (showSuggestions && event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          dismissSuggestions();
        }
      }}
    >
      <div className={labelHidden ? "sr-only" : "flex min-h-6 flex-wrap items-center gap-x-1"}>
      <Label htmlFor={inputId} className={cn("gap-1.5 text-xs font-semibold tracking-wide", disabled && "opacity-70")}>
        {label}
        {modified && <span className="size-1.5 rounded-full bg-primary" title={t`Modified`}><span className="sr-only"><Trans>Modified</Trans></span></span>}
      </Label>
      {(description || disabled) && !labelHidden && <EditorInfo label={label}>
        {disabled && <span className="block font-medium"><Trans>Edit the directive in the lyrics editor to change this value.</Trans></span>}
        {description}
      </EditorInfo>}
      {action && <div className="ml-auto">{action}</div>}
      </div>
      {innerInput}
      {counter && <p id={`${inputId}-counter`} className="text-right text-xs text-muted-foreground">{counter}</p>}
      {displayError && <p id={`${inputId}-error`} className="text-xs text-destructive">{error}</p>}
      {showSuggestions && (
        <ul
          aria-label={`${label} suggestions`}
          className="absolute inset-x-0 top-full z-20 hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md group-focus-within/metadata-field:block"
        >
          {suggestions.map((suggestion) => (
            <li key={suggestion}>
              <button
                type="button"
                className="w-full rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                // Keep the list open until the click selects the suggestion.
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(suggestion);
                  dismissSuggestions();
                }}
              >
                {suggestion}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default MetadataField;
