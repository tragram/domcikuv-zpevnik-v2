import { Trans, useLingui } from "@lingui/react/macro";
import {
  Columns2,
  Maximize,
  MoveDiagonal,
  MoveHorizontal,
  PencilRuler,
  Repeat
} from "lucide-react";
import React from "react";
import type { FullScreenHandle } from "react-full-screen";
import { useMediaQuery } from "usehooks-ts";
import FancySwitch, { type Option } from "~/components/FancySwitch";
import { CheckboxRow, CompactItem } from "~/components/RichDropdown";
import { cn } from "~/lib/utils";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "~/components/ui/dropdown-menu";
import {
  type LayoutPreset,
  type LayoutSettings,
  useViewSettingsStore,
} from "../hooks/viewSettingsStore";

/** In "Scroll", the song always takes the whole width in a single column. */
const columnsUnavailable = (layout: LayoutSettings) => layout.fitScreenMode === "fitX";

export const layoutSettingsClassNames = (layout: LayoutSettings) => {
  return [
    layout.repeatPartsChords ? "" : "repeated-chords-hidden",
    layout.repeatParts ? "repeated-parts-shown" : "repeated-parts-hidden",
    `fit-screen-${layout.fitScreenMode}`,
  ];
};

/** The quick choice of a layout, on the toolbar. */
export const LayoutPresetSwitch: React.FC<{
  fullScreenHandle: FullScreenHandle;
}> = ({ fullScreenHandle }) => {
  const { t } = useLingui();
  const { layout, actions } = useViewSettingsStore();
  // The smallest screens have no room for "Custom".
  const isNarrow = useMediaQuery("(max-width: 399.98px)");
  const options: Option<LayoutPreset>[] = [
    { icon: <MoveDiagonal />, label: t`Compact`, value: "compact" },
    ...(isNarrow ? [] : [{ icon: <PencilRuler />, label: t`Custom`, value: "custom" as const }]),
    { icon: <MoveHorizontal />, label: t`Scroll`, value: "maximizeFontSize" },
  ];

  return (
    <div className="flex h-full grow justify-center">
      <FancySwitch
        options={options}
        selectedOption={actions.getCurrentPreset()}
        setSelectedOption={(preset) => {
          actions.applyPreset(preset);
          const isAgain = !isNarrow && layout.fitScreenMode === "fitXY";
          if (preset === "compact" && (layout.compactInFullScreen || isAgain)) {
            fullScreenHandle.enter();
          }
        }}
        // No room for them next to the row of keys (KEY_ROW_QUERY), up to where both fit.
        labelClassName="max-[880px]:hidden min-[1200px]:max-[1440px]:hidden"
      />
    </div>
  );
};

/** One row for the number of columns. The row itself goes through the choices, for the keyboard. */
const ColumnsItem: React.FC = () => {
  const { t } = useLingui();
  const { layout, actions } = useViewSettingsStore();
  const options = [
    { label: "1", settings: { multiColumns: false } },
    { label: "2", settings: { multiColumns: true, smartColumns: false } },
    { label: t`Auto`, settings: { multiColumns: true, smartColumns: true } },
  ];
  const selected = !layout.multiColumns ? 0 : layout.smartColumns ? 2 : 1;
  const selectedLabel = options[selected].label;

  return (
    <DropdownMenuItem
      aria-label={t`Columns: ${selectedLabel}`}
      disabled={columnsUnavailable(layout)}
      onSelect={(event) => {
        event.preventDefault();
        actions.setLayoutSettings(options[(selected + 1) % options.length].settings);
      }}
    >
      <CompactItem.Shell>
        <CompactItem.Icon><Columns2 /></CompactItem.Icon>
        <CompactItem.Body title={t`Columns`} />
        <span className="flex shrink-0 rounded-full bg-card outline outline-border">
          {options.map(({ label, settings }, index) => (
            <span
              key={index}
              onClick={(event) => {
                event.stopPropagation();
                actions.setLayoutSettings(settings);
              }}
              className={cn(
                "min-w-8 cursor-pointer rounded-full px-2.5 py-1 text-center text-xs font-medium",
                index === selected && "bg-brand text-foreground dark:text-background hc:bg-primary hc:text-primary-foreground",
              )}
            >
              {label}
            </span>
          ))}
        </span>
      </CompactItem.Shell>
    </DropdownMenuItem>
  );
};

/** Also in the settings of the editor. */
export const RepeatSectionsItem: React.FC = () => {
  const { t } = useLingui();
  const { layout, actions } = useViewSettingsStore();
  return (
    <CheckboxRow
      icon={<Repeat />}
      title={t`Repeat sections`}
      subtitle={t`Shows repeated sections (e.g. a second identical chorus) instead of referencing them`}
      checked={layout.repeatParts}
      onCheckedChange={(repeatParts) => {
        actions.setLayoutSettings({ repeatParts });
        actions.setCustomLayoutPreset({ repeatParts });
      }}
    />
  );
};

export const LayoutSettingsDropdownSection: React.FC = () => {
  const { t } = useLingui();
  const { layout, actions } = useViewSettingsStore();

  return (
    <>
      <CompactItem.Header><Trans>Font size</Trans></CompactItem.Header>
      <DropdownMenuSeparator />
      <CheckboxRow
        icon={<MoveDiagonal />}
        title={t`Compact`}
        subtitle={t`Fits song to screen (no scrolling needed)`}
        checked={layout.fitScreenMode === "fitXY"}
        onCheckedChange={() => actions.setLayoutSettings({ fitScreenMode: "fitXY" })}
      />
      <CheckboxRow
        icon={<MoveHorizontal />}
        title={t`Scroll`}
        subtitle={t`Fits song to screen width`}
        checked={layout.fitScreenMode === "fitX"}
        onCheckedChange={() => actions.setLayoutSettings({ fitScreenMode: "fitX" })}
      />

      <CompactItem.Header><Trans>Contents</Trans></CompactItem.Header>
      <DropdownMenuSeparator />
      <ColumnsItem />
      <RepeatSectionsItem />
      <CheckboxRow
        icon={<Maximize />}
        title={t`Auto fullscreen in compact view`}
        subtitle={t`Switching to the compact layout also enters fullscreen`}
        checked={layout.compactInFullScreen}
        onCheckedChange={(compactInFullScreen) => actions.setLayoutSettings({ compactInFullScreen })}
      />
    </>
  );
};
