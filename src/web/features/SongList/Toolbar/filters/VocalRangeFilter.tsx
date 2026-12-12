import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { RangeSlider } from "~/components/ui/slider";
import { Music } from "lucide-react";
import { JSX } from "react";

export type VocalRangeValue = "all" | [number, number];

interface VocalRangeSliderProps {
  maxRange: number;
  vocalRangeFilter: VocalRangeValue;
  setVocalRangeFilter: (range: VocalRangeValue) => void;
}

interface VocalRangeFilterProps extends VocalRangeSliderProps {
  iconOnly: boolean;
  roundedRight?: boolean;
}

const VocalRangeSlider = ({
  maxRange,
  vocalRangeFilter,
  setVocalRangeFilter,
}: VocalRangeSliderProps): JSX.Element => {
  const { t } = useLingui();
  const currentValue: [number, number] =
    vocalRangeFilter === "all" ? [0, maxRange] : vocalRangeFilter;

  const setValue = (value: number[]) => {
    if (value[0] === 0 && value[1] === maxRange) {
      setVocalRangeFilter("all");
    } else {
      setVocalRangeFilter(value as [number, number]);
    }
  };

  return (
    <RangeSlider
      label={t`Semitones`}
      step={1}
      min={0}
      max={maxRange}
      defaultValue={currentValue}
      value={currentValue}
      className="max-w-md"
      onValueChange={(value) => setValue(value)}
    />
  );
};

export const VocalRangeFilter = ({
  maxRange,
  vocalRangeFilter,
  setVocalRangeFilter,
  iconOnly,
  roundedRight = true,
}: VocalRangeFilterProps): JSX.Element => {
  const { t } = useLingui();
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="circular"
              isActive={vocalRangeFilter !== "all"}
              className={`shadow-none outline-0 font-bold rounded-l-none ${roundedRight ? "" : "rounded-r-none"}`}
            >
              <Music />
              {!iconOnly && <Trans>Range</Trans>}
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>
          <p><Trans>Vocal range</Trans></p>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        aria-label={t`Vocal range filter slider`}
        className="w-80"
        sideOffset={16}
      >
        <DropdownMenuLabel><Trans>Select song range</Trans></DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem key="slider" onSelect={(e) => e.preventDefault()}>
          <VocalRangeSlider
            maxRange={maxRange}
            vocalRangeFilter={vocalRangeFilter}
            setVocalRangeFilter={setVocalRangeFilter}
          />
        </DropdownMenuItem>
        <DropdownMenuItem
          key="reset"
          onClick={() => setVocalRangeFilter("all")}
        >
          <Trans>Reset</Trans>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export const VocalRangeDropdownSection = (
  maxRange: number,
  vocalRangeFilter: VocalRangeValue,
  setVocalRangeFilter: (range: VocalRangeValue) => void,
): JSX.Element => {
  return (
    <>
      <DropdownMenuLabel><Trans>Select song range</Trans></DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuItem key="slider" onSelect={(e) => e.preventDefault()}>
        <VocalRangeSlider
          maxRange={maxRange}
          vocalRangeFilter={vocalRangeFilter}
          setVocalRangeFilter={setVocalRangeFilter}
        />
      </DropdownMenuItem>
      <DropdownMenuItem
        key="reset"
        onClick={() => setVocalRangeFilter("all")}
        onSelect={(e) => e.preventDefault()}
      >
        <Trans>Reset</Trans>
      </DropdownMenuItem>
    </>
  );
};
