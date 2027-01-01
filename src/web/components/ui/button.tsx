import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "~/lib/utils";

/** The look of every button on a page or in a dialog that is not the main action, and of a toggle that is off there. */
const quiet = cn("bg-card text-primary hover:bg-accent outline-border");

/** What is on a toolbar has a frame only in dark mode and in high contrast; otherwise its own color sets it apart. */
export const controlFrame = cn("outline-2 outline-transparent dark:outline-border hc:outline-border");

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-5 shrink-0 [&_svg]:shrink-0 focus-visible:border-ring aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90",
        destructive:
          "bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40",
        "destructive-outline":
          "border border-destructive/60 bg-card text-destructive shadow-xs hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destructive",
        // With a label: the border shows that it is a button.
        outline: `${quiet} border shadow-xs`,
        // Icons only, and the least important action.
        ghost: quiet,
        link: "text-primary underline-offset-4 hover:underline",
        toolbar:
          "text-primary hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2",
        // On the toolbars and over a song. In light mode it looks active while its menu is open.
        circular: `bg-control text-control-foreground hover:bg-control-hover rounded-full ${controlFrame} not-dark:not-hc:[&[aria-haspopup]]:aria-expanded:bg-brand not-dark:not-hc:[&[aria-haspopup]]:aria-expanded:text-foreground`,
      },
      size: {
        default: "h-10 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-12 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-10",
      },
      // Only for toggles: it replaces the colors of the variant (default or
      // circular). Leave it out for buttons that do something.
      isActive: {
        true: "",
        false: "",
      },
    },
    compoundVariants: [
      { variant: "default", isActive: false, className: quiet },
      {
        variant: "circular",
        isActive: true,
        className: "bg-brand text-foreground hover:bg-brand/90 dark:text-background dark:outline-background hc:bg-primary hc:text-primary-foreground hc:hover:bg-primary/90",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

function Button({
  className,
  variant,
  isActive,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      data-slot="button"
      data-active={isActive === true || undefined}
      className={cn(buttonVariants({ variant, isActive, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
