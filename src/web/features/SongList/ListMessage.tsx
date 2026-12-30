import type { ComponentProps, ReactNode } from "react";

import { TextInLine } from "~/components/ui/text-in-line";
import { cn } from "~/lib/utils";

/** What the song list has to say about its results, optionally with a link that does something about it. */
export function ListMessage({ action, onAction, className, children, ...props }: {
  action?: ReactNode;
  onAction?: () => void;
} & ComponentProps<"p">) {
  return (
    <TextInLine className={cn("py-5", className)}>
      <p className="text-center text-sm text-balance" {...props}>
        {children}
        {action && (
          <>
            {" "}
            <button type="button" className="cursor-pointer underline underline-offset-2 hover:no-underline" onClick={onAction}>
              {action}
            </button>
          </>
        )}
      </p>
    </TextInLine>
  );
}
