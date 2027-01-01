import { Toaster as Sonner, type ToasterProps } from "sonner";
import { useTheme } from "~/components/ThemeProvider";
import { cn } from "~/lib/utils";

/** Sonner's own stylesheet is not in a cascade layer, so overriding it takes `!`. */
const Toaster = (props: ToasterProps) => {
  const { theme } = useTheme();

  return (
    <Sonner
      theme={theme}
      className="font-display!"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          title: cn("text-balance"),
          description: cn("text-balance text-muted-foreground!"),
          actionButton: cn("bg-primary! text-primary-foreground! hover:bg-primary/90! focus-visible:ring-2! focus-visible:ring-ring!"),
          cancelButton: cn("bg-secondary! text-secondary-foreground!"),
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
