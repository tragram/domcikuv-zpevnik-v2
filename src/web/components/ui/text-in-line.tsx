import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

/**
 * Text between two horizontal lines, together as wide as a song row. The lines
 * are shown only if the text leaves at least 40 px for each (64 with the gap).
 */
export function TextInLine({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("container mx-auto flex max-w-3xl items-center px-2 text-primary font-medium sm:pr-4", className)}>
      <div className="@container flex-1"><div className="mr-6 hidden h-0.5 bg-border @min-[64px]:block" /></div>
      {children}
      <div className="@container flex-1"><div className="ml-6 hidden h-0.5 bg-border @min-[64px]:block" /></div>
    </div>
  );
}
