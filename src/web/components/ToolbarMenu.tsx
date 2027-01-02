import type { ComponentProps, ReactNode, Ref } from "react";
import {
  songPanelClassName,
  toolbarPanelPlacement,
} from "~/features/SongView/components/songPanel";
import { cn } from "~/lib/utils";
import { focusRowAction } from "./RichDropdown";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

interface ToolbarMenuProps
  extends Pick<ComponentProps<typeof DropdownMenu>, "open" | "onOpenChange" | "modal"> {
  icon: ReactNode;
  label: string;
  isActive?: boolean;
  disabled?: boolean;
  contentRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}

/** A button on a toolbar that opens a menu. */
export function ToolbarMenu({
  icon,
  label,
  isActive,
  disabled,
  contentRef,
  children,
  // The song stays usable, and its changes visible, behind an open menu.
  modal = false,
  ...menu
}: ToolbarMenuProps) {
  return (
    <DropdownMenu modal={modal} {...menu}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon"
              variant="circular"
              isActive={isActive}
              disabled={disabled}
              aria-label={label}
            >
              {icon}
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent><p>{label}</p></TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        ref={contentRef}
        onKeyDown={focusRowAction}
        {...toolbarPanelPlacement}
        className={cn(songPanelClassName, "w-80 max-w-[calc(100vw-2rem)] max-h-[min(85dvh,var(--radix-dropdown-menu-content-available-height))] overscroll-y-contain")}
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
