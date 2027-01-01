import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import React from "react";
import { Guitar, Piano, ArrowDownUp, ChevronsLeftRightEllipsis, Music4 } from "lucide-react";
import { Button } from "~/components/ui/button";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator,
} from "~/components/ui/dropdown-menu";
import { useViewSettingsStore } from "../hooks/viewSettingsStore";
import { CompactItem } from "~/components/RichDropdown";

export interface ChordSettings {
  showChords: boolean;
  czechChordNames: boolean;
  inlineChords: boolean;
  showInterludes: boolean;
  showStrumming: boolean;
}

const chordSettingsNames = [
  "showChords",
  "czechChordNames",
  "inlineChords",
  "showInterludes",
  "showStrumming",
];

const chordSettingsValues: Record<
  keyof ChordSettings,
  { icon: React.ReactElement; label: MessageDescriptor; description?: MessageDescriptor }
> = {
  showChords: { icon: <Guitar />, label: msg`Show chords` },
  czechChordNames: {
    icon: <Piano />,
    label: msg`Czech notation`,
    description: msg`Uses A-B-H-C instead of A-Bb-B-C`,
  },
  inlineChords: {
    icon: <ChevronsLeftRightEllipsis />,
    label: msg`Chords inline`,
  },
  showInterludes: {
    icon: <Music4 />,
    label: msg`Show interludes`,
    description: msg`Shows instrumental interlude sections`,
  },
  showStrumming: {
    icon: <ArrowDownUp />,
    label: msg`Show strumming`,
    description: msg`Shows strumming patterns`,
  },
};

export const chordSettingsClassNames = (chords: ChordSettings) => {
  return [
    chords.inlineChords ? "chords-inline" : "",
    chords.showChords ? "" : "chords-hidden",
    chords.showInterludes ? "" : "interludes-hidden",
    chords.showStrumming ? "" : "strumming-hidden",
  ];
};

export const ChordSettingsDropdownMenu: React.FC = () => {
  const { i18n } = useLingui();
  const { chords: chordSettings, actions } = useViewSettingsStore();

  const toggleSetting = (key: keyof ChordSettings) => {
    actions.setChordSettings({ [key]: !chordSettings[key] });
  };

  return (
    <>
      <CompactItem.Header><Trans>Chord settings</Trans></CompactItem.Header>
      <DropdownMenuSeparator />
      {chordSettingsNames.map((k) => {
        const setting =
          chordSettingsValues[k as keyof typeof chordSettingsValues];
        return (
          <DropdownMenuCheckboxItem
            key={k}
            checked={chordSettings[k as keyof ChordSettings]}
            disabled={k !== "showChords" && !chordSettings.showChords}
            onCheckedChange={() => toggleSetting(k as keyof ChordSettings)}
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

export const ChordSettingsButtons: React.FC = () => {
  const { i18n } = useLingui();
  const { chords: chordSettings, actions } = useViewSettingsStore();

  const toggleSetting = (key: keyof ChordSettings) => {
    actions.setChordSettings({ [key]: !chordSettings[key] });
  };

  return (
    <>
      <Button
        size="icon"
        variant="circular"
        isActive={chordSettings.showChords}
        className="hidden sm:flex"
        aria-label={i18n._(chordSettingsValues.showChords.label)}
        onClick={() => toggleSetting("showChords")}
      >
        {chordSettingsValues.showChords.icon}
      </Button>
      <Button
        size="icon"
        variant="circular"
        className="max-[620px]:hidden"
        isActive={chordSettings.inlineChords}
        disabled={!chordSettings.showChords}
        aria-label={i18n._(chordSettingsValues.inlineChords.label)}
        onClick={() => toggleSetting("inlineChords")}
      >
        {chordSettingsValues.inlineChords.icon}
      </Button>
    </>
  );
};
