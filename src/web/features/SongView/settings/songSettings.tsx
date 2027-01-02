import { useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { Guitar, LayoutTemplate } from "lucide-react";
import { ToolbarMenu } from "~/components/ToolbarMenu";
import { ChordSettingsDropdownMenu } from "./ChordSettingsMenu";
import { LayoutSettingsDropdownSection } from "./LayoutSettings";

/**
 * The settings of an open song. Each group is a menu on the song's toolbar (SongSettingsMenu), or,
 * where there is no room for it, a page of the settings menu (ToolbarSettings).
 */
export const songSettings = {
  layout: {
    icon: <LayoutTemplate />,
    title: msg`Layout`,
    subtitle: msg`Font size, columns, repeated sections`,
    Content: LayoutSettingsDropdownSection,
  },
  chords: {
    icon: <Guitar />,
    title: msg`Chords`,
    subtitle: msg`Notation, inline chords, strumming`,
    Content: ChordSettingsDropdownMenu,
  },
};

export type SongSettingsGroup = keyof typeof songSettings;

export function SongSettingsMenu({ group }: { group: SongSettingsGroup }) {
  const { i18n } = useLingui();
  const { icon, title, Content } = songSettings[group];
  return <ToolbarMenu icon={icon} label={i18n._(title)}><Content /></ToolbarMenu>;
}
