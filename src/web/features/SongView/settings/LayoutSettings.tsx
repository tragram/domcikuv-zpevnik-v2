import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  Brain,
  Columns2,
  Fullscreen,
  Maximize,
  MoveDiagonal,
  MoveHorizontal,
  PencilRuler,
  Repeat
} from "lucide-react";
import React from "react";
import type { FullScreenHandle } from "react-full-screen";
import FancySwitch from "~/components/FancySwitch";
import { CompactItem } from "~/components/RichDropdown";
import { Button } from "~/components/ui/button";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator
} from "~/components/ui/dropdown-menu";
import { LoopNoteIcon } from "~/components/ui/loop-note-icon";
import {
  type LayoutPreset,
  type LayoutSettings,
  useViewSettingsStore,
} from "../hooks/viewSettingsStore";
import SmartColumnIcon from "./smart_columns_icon";

const layoutSettingsBoolsKeys = [
  "multiColumns",
  "smartColumns",
  "repeatParts",
  "repeatPartsChords",
  "compactInFullScreen",
] as const satisfies ReadonlyArray<keyof LayoutSettings>;

// Labels are message descriptors: render them with i18n._().
export const layoutSettingsValues: Record<
  (typeof layoutSettingsBoolsKeys)[number],
  { icon: React.ReactElement; label: MessageDescriptor; description?: MessageDescriptor }
> = {
  multiColumns: {
    icon: <Columns2 />,
    label: msg`Multicolumn view`,
    description: msg`Splits the song into two columns`,
  },
  smartColumns: {
    icon: <Brain />,
    label: msg`Smart columns`,
    description: msg`Finds optimum number of columns to maximize font size while fitting the whole song on screen`,
  },
  repeatParts: {
    icon: <Repeat />,
    label: msg`Repeat sections`,
    description: msg`Shows repeated sections (e.g. a second identical chorus) instead of referencing them`,
  },
  repeatPartsChords: {
    icon: <LoopNoteIcon />,
    label: msg`Show chords in repeated sections`,
  },
  compactInFullScreen: {
    icon: <Maximize />,
    label: msg`Auto fullscreen in compact view`,
    description: msg`Switching to the compact layout also enters fullscreen`,
  },
};

/** In "Scroll", the song always takes the whole width in a single column. */
const columnsUnavailable = (layout: LayoutSettings) => layout.fitScreenMode === "fitX";

export const layoutSettingsClassNames = (layout: LayoutSettings) => {
  return [
    layout.repeatPartsChords ? "" : "repeated-chords-hidden",
    layout.repeatParts ? "repeated-parts-shown" : "repeated-parts-hidden",
    `fit-screen-${layout.fitScreenMode}`,
  ];
};

export const LayoutSettingsToolbar: React.FC<{
  fullScreenHandle: FullScreenHandle;
}> = ({ fullScreenHandle }) => {
  const { t } = useLingui();
  const { layout, actions } = useViewSettingsStore();
  const layoutPreset = actions.getCurrentPreset();
  const presetOptions = [
    {
      icon: <MoveDiagonal />,
      label: t`Compact`,
      value: "compact" as LayoutPreset,
    },
    {
      icon: <PencilRuler />,
      label: t`Custom`,
      value: "custom" as LayoutPreset,
    },
    {
      icon: <MoveHorizontal />,
      label: t`Scroll`,
      value: "maximizeFontSize" as LayoutPreset,
    },
  ];

  return (
    <>
      <Button
        size="icon"
        variant="circular"
        className="max-[525px]:hidden"
        isActive={layout.multiColumns && !columnsUnavailable(layout)}
        disabled={columnsUnavailable(layout)}
        aria-label={t`Multicolumn view`}
        onClick={() =>
          actions.setLayoutSettings({ multiColumns: !layout.multiColumns })
        }
      >
        {layout.smartColumns ? <SmartColumnIcon /> : <Columns2 />}
      </Button>

      <Button
        size="icon"
        variant="circular"
        className="max-[620px]:hidden"
        aria-label={t`Enter fullscreen`}
        onClick={fullScreenHandle.enter}
      >
        <Fullscreen />
      </Button>

      <div
        className="flex flex-grow h-full align-center justify-center max-xsm:hidden max-md:[&_.fancy-switch-label]:hidden"
        id="preset-selector-large"
      >
        <FancySwitch
          options={presetOptions}
          setSelectedOption={(preset: LayoutPreset) => {
            actions.applyPreset(preset);
            if (
              (preset === "compact" && layout.compactInFullScreen) ||
              (preset === "compact" && layout.fitScreenMode === "fitXY")
            ) {
              fullScreenHandle.enter();
            }
          }}
          selectedOption={layoutPreset}
          roundedClass={"rounded-full"}
        />
      </div>
      <div
        className="flex flex-grow h-full align-center justify-center [&_.fancy-switch-label]:hidden xsm:hidden"
        id="preset-selector-small"
      >
        <FancySwitch
          options={presetOptions.filter((o) => o.value !== "custom")}
          setSelectedOption={(preset: LayoutPreset) => {
            actions.applyPreset(preset);
            if (preset === "compact" && layout.compactInFullScreen) {
              fullScreenHandle.enter();
            }
          }}
          selectedOption={layoutPreset}
          hiddenHighlightOnOther={true}
          roundedClass={"rounded-full"}
        />
      </div>
    </>
  );
};

export const LayoutSettingsDropdownSection: React.FC = () => {
  const { t, i18n } = useLingui();
  const { layout: layoutSettings, actions } = useViewSettingsStore();
  function setBothSettings(modifiedSettings: Partial<LayoutSettings>) {
    actions.setLayoutSettings({ ...modifiedSettings });
    actions.setCustomLayoutPreset({ ...modifiedSettings });
  }

  return (
    <>
      <CompactItem.Header><Trans>Font size</Trans></CompactItem.Header>
      <DropdownMenuSeparator />

      <DropdownMenuCheckboxItem
        key="fitXY"
        checked={layoutSettings.fitScreenMode === "fitXY"}
        onSelect={(e) => e.preventDefault()}
        onCheckedChange={() =>
          actions.setLayoutSettings({ fitScreenMode: "fitXY" })
        }
      >
        <CompactItem.Shell>
          <CompactItem.Icon>
            <MoveDiagonal />
          </CompactItem.Icon>
          <CompactItem.Body
            title={t`Compact`}
            subtitle={t`Fits song to screen (no scrolling needed)`}
          />
        </CompactItem.Shell>
      </DropdownMenuCheckboxItem>

      <DropdownMenuCheckboxItem
        key="fitX"
        checked={layoutSettings.fitScreenMode === "fitX"}
        onSelect={(e) => e.preventDefault()}
        onCheckedChange={() =>
          actions.setLayoutSettings({ fitScreenMode: "fitX" })
        }
      >
        <CompactItem.Shell>
          <CompactItem.Icon>
            <MoveHorizontal />
          </CompactItem.Icon>
          <CompactItem.Body
            title={t`Scroll`}
            subtitle={t`Fits song to screen width`}
          />
        </CompactItem.Shell>
      </DropdownMenuCheckboxItem>

      <CompactItem.Header><Trans>Contents</Trans></CompactItem.Header>
      <DropdownMenuSeparator />

      {layoutSettingsBoolsKeys.map((k) => {
        const setting = layoutSettingsValues[k];
        return (
          <DropdownMenuCheckboxItem
            key={k}
            checked={layoutSettings[k]}
            disabled={(k === "multiColumns" || k === "smartColumns") && columnsUnavailable(layoutSettings)}
            onCheckedChange={() =>
              ["repeatParts", "repeatPartsChords"].includes(k)
                ? setBothSettings({ [k]: !layoutSettings[k] })
                : actions.setLayoutSettings({ [k]: !layoutSettings[k] })
            }
            onSelect={(e) => e.preventDefault()}
          >
            <CompactItem.Shell>
              <CompactItem.Icon>{setting.icon}</CompactItem.Icon>
              <CompactItem.Body
                title={i18n._(setting.label)}
                subtitle={setting.description && i18n._(setting.description)}
              />
            </CompactItem.Shell>
          </DropdownMenuCheckboxItem>
        );
      })}
    </>
  );
};
