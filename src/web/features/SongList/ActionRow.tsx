import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** A button with the size and shape of a song row, with an icon in place of the picture. */
// The hover color is see-through, so it is laid over the background as a gradient;
// otherwise the edge of the bar would show through the circle.
export function ActionRow({ icon: Icon, title, subtitle, onClick }: {
  icon: LucideIcon;
  title: ReactNode;
  subtitle?: ReactNode;
  onClick: () => void;
}) {
  return (
    <div className="container mx-auto max-w-3xl py-5 pl-4 pr-2 sm:pr-4">
      <button
        type="button"
        onClick={onClick}
        className="group relative flex h-14 w-full cursor-pointer flex-col justify-center rounded-full border-2 border-border bg-card pl-[70px] pr-6 text-left text-sm text-primary from-accent to-accent hover:bg-linear-to-r focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <span className="absolute -left-2.5 inset-y-0 my-auto flex size-16 items-center justify-center rounded-full border-2 border-border bg-card from-accent to-accent group-hover:bg-linear-to-r">
          <Icon className="size-7" />
        </span>
        <span className="max-w-full truncate font-bold">{title}</span>
        {subtitle && <span className="max-w-full truncate text-muted-foreground">{subtitle}</span>}
      </button>
    </div>
  );
}
