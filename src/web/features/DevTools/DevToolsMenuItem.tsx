import { Link } from "@tanstack/react-router";
import { Wrench } from "lucide-react";
import { CompactItem } from "~/components/RichDropdown";
import { DropdownMenuItem } from "~/components/ui/dropdown-menu";

/** Settings menu entry for /dev; only rendered by the dev server. */
export function DevToolsMenuItem() {
  return (
    <DropdownMenuItem asChild>
      <Link to="/dev">
        <CompactItem.Shell>
          <CompactItem.Icon><Wrench /></CompactItem.Icon>
          <CompactItem.Body title="Dev tools" />
        </CompactItem.Shell>
      </Link>
    </DropdownMenuItem>
  );
}
