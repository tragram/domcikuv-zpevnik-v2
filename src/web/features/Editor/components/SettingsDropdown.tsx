import { Trans } from "@lingui/react/macro";
import { Settings2 } from "lucide-react";
import React from "react";
import { CompactItem } from "~/components/RichDropdown";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { ChordSettingsDropdownMenu } from "../../SongView/settings/ChordSettingsMenu";
import { RepeatSectionsItem } from "../../SongView/settings/LayoutSettings";

const SettingsDropdown: React.FC = () => {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="toolbar">
          <Trans>Settings</Trans>
          <Settings2 size={32} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-80 max-w-[calc(100vw-2rem)] max-h-[85dvh] overflow-y-auto">
        <CompactItem.Header><Trans>Contents</Trans></CompactItem.Header>
        <DropdownMenuSeparator />
        <RepeatSectionsItem />
        <CompactItem.Header><Trans>Chord settings</Trans></CompactItem.Header>
        <DropdownMenuSeparator />
        <ChordSettingsDropdownMenu />
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default SettingsDropdown;
