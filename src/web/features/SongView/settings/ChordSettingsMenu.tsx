import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import React from "react";
import { Guitar, Piano, ArrowDownUp, ChevronsLeftRightEllipsis, Music4 } from "lucide-react";
import { LoopNoteIcon } from "~/components/ui/loop-note-icon";
import { useViewSettingsStore } from "../hooks/viewSettingsStore";
import { CheckboxRow } from "~/components/RichDropdown";

export interface ChordSettings {
  showChords: boolean;
  czechChordNames: boolean;
  inlineChords: boolean;
  showInterludes: boolean;
  showStrumming: boolean;
}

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

/** Belongs to the layout, whose presets set it, but it is about chords. */
const RepeatedChordsItem: React.FC = () => {
  const { t } = useLingui();
  const { layout, chords, actions } = useViewSettingsStore();
  return (
    <CheckboxRow
      icon={<LoopNoteIcon />}
      title={t`Repeated chords`}
      subtitle={t`Shows chords even if an earlier section has the same ones`}
      checked={layout.repeatPartsChords}
      disabled={!chords.showChords}
      onCheckedChange={(repeatPartsChords) => {
        actions.setLayoutSettings({ repeatPartsChords });
        actions.setCustomLayoutPreset({ repeatPartsChords });
      }}
    />
  );
};

export const ChordSettingsDropdownMenu: React.FC = () => {
  const { i18n } = useLingui();
  const { chords, actions } = useViewSettingsStore();

  return (
    <>
      {(Object.keys(chordSettingsValues) as (keyof ChordSettings)[]).map((key) => {
        const { icon, label, description } = chordSettingsValues[key];
        return (
          <CheckboxRow
            key={key}
            icon={icon}
            title={i18n._(label)}
            subtitle={description && i18n._(description)}
            checked={chords[key]}
            disabled={key !== "showChords" && !chords.showChords}
            onCheckedChange={(checked) => actions.setChordSettings({ [key]: checked })}
          />
        );
      })}
      <RepeatedChordsItem />
    </>
  );
};
