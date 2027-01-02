import type { ComponentProps, KeyboardEvent, ReactNode } from "react";
import { Description } from "./ui/description";
import { DropdownMenuCheckboxItem, DropdownMenuLabel } from "./ui/dropdown-menu";
import { cn } from "~/lib/utils";
import { AvatarWithFallback } from "~/components/ui/avatar";

// 1. Unified Section Header
const Header = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <DropdownMenuLabel
    className={cn(
      "text-xs font-semibold uppercase tracking-wider text-primary pb-2",
      className,
    )}
  >
    {children}
  </DropdownMenuLabel>
);

// 2. The Flex Shell
const Shell = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <div className={cn("flex items-center gap-3 w-full min-w-0", className)}>
    {children}
  </div>
);

// 3. Circular Leading Elements
const Icon = ({
  children,
  size = 8,
  className,
}: {
  children: ReactNode;
  size?: number;
  className?: string;
}) => {
  // Automatically scale the inner SVG so it fits neatly inside smaller wrappers
  const innerSizeClass = size <= 6 ? "[&_svg]:!size-3.5" : "[&_svg]:!size-4";

  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-card text-primary *:stroke-current! *:text-primary! outline outline-border",
        `size-${size}`,
        innerSizeClass,
        className,
      )}
    >
      {children}
    </div>
  );
};

const Avatar = ({
  src,
  fallback,
  className,
}: {
  src?: string;
  fallback: string;
  className?: string;
}) => (
  <AvatarWithFallback
    avatarSrc={src}
    fallbackStr={fallback}
    avatarClassName={cn("h-8 w-8 rounded-full flex-shrink-0", className)}
    fallbackClassName="text-xs rounded-full"
  />
);

// 4. Stacked Text Body
const Body = ({
  title,
  subtitle,
  titleClass,
  subtitleClass,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  titleClass?: string;
  subtitleClass?: string;
}) => (
  <div className="flex flex-col flex-1 justify-center min-w-0">
    <span className={cn("truncate font-medium", titleClass)}>{title}</span>
    {subtitle && (
      <Description className={cn("line-clamp-2", subtitleClass)}>
        {subtitle}
      </Description>
    )}
  </div>
);

// 5. Trailing Elements
const Trailing = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <div className={cn("text-xs text-primary text-right", className)}>
    {children}
  </div>
);

/**
 * A subtitle with a small link at its end, for a rare action that belongs to the
 * row. Always one line. By keyboard, the right arrow goes to the link (focusRowAction).
 */
export function SubtitleWithAction({ children, action, onAction }: {
  children: ReactNode;
  action: ReactNode;
  onAction: () => void;
}) {
  const focusRow = (link: HTMLElement) => link.closest<HTMLElement>('[role^="menuitem"]')?.focus();
  return (
    <span className="flex gap-1">
      <span className="truncate">{children}</span>
      <span aria-hidden>·</span>
      <button
        type="button"
        tabIndex={-1}
        data-row-action
        className="shrink-0 cursor-pointer underline"
        onClick={(event) => {
          event.stopPropagation();
          focusRow(event.currentTarget);
          onAction();
        }}
        onKeyDown={(event) => {
          // Otherwise the row would be selected, or the page of the menu closed.
          if (["Enter", " ", "ArrowLeft"].includes(event.key)) event.stopPropagation();
          if (["ArrowLeft", "ArrowUp", "ArrowDown"].includes(event.key)) focusRow(event.currentTarget);
        }}
      >
        {action}
      </button>
    </span>
  );
}

/** For the menu's onKeyDown. */
export function focusRowAction(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== "ArrowRight" || !(event.target instanceof HTMLElement)) return;
  event.target.querySelector<HTMLElement>("[data-row-action]")?.focus();
}

// 6. Standard Export
export const RichItem = {
  Header,
  Shell,
  Icon,
  Avatar,
  Body,
  Trailing,
};

// 7. Compact Export (Overrides defaults for tighter menus)
export const CompactItem = {
  Header,
  Shell: ({
    children,
    className,
  }: {
    children: ReactNode;
    className?: string;
  }) => (
    <Shell className={cn("gap-2 text-[0.8rem]", className)}>{children}</Shell>
  ),
  Icon: ({
    children,
    size = 6,
    className,
  }: {
    children: ReactNode;
    size?: number;
    className?: string;
  }) => (
    <Icon size={size} className={className}>
      {children}
    </Icon>
  ),
  Avatar: ({
    src,
    fallback,
    className,
  }: {
    src?: string;
    fallback: string;
    className?: string;
  }) => (
    <Avatar
      src={src}
      fallback={fallback}
      className={cn("h-6 w-6", className)}
    />
  ),
  Body: ({
    title,
    subtitle,
    titleClass,
    subtitleClass,
  }: {
    title: ReactNode;
    subtitle?: ReactNode;
    titleClass?: string;
    subtitleClass?: string;
  }) => (
    <Body
      title={title}
      subtitle={subtitle}
      titleClass={cn("font-normal", titleClass)}
      subtitleClass={subtitleClass}
    />
  ),
  Trailing,
};

interface CheckboxRowProps
  extends Pick<ComponentProps<typeof DropdownMenuCheckboxItem>, "checked" | "disabled" | "onCheckedChange"> {
  icon: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
}

/** A setting that is on or off. The menu stays open after a change. */
export const CheckboxRow = ({ icon, title, subtitle, ...props }: CheckboxRowProps) => (
  <DropdownMenuCheckboxItem onSelect={(event) => event.preventDefault()} {...props}>
    <CompactItem.Shell>
      <CompactItem.Icon>{icon}</CompactItem.Icon>
      <CompactItem.Body title={title} subtitle={subtitle} />
    </CompactItem.Shell>
  </DropdownMenuCheckboxItem>
);
