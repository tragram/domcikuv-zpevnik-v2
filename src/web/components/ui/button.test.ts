import { describe, expect, it } from "vitest";
import { cn } from "~/lib/utils";
import { buttonVariants } from "./button";

type Options = NonNullable<Parameters<typeof buttonVariants>[0]>;
const classes = (options: Options) => cn(buttonVariants(options)).split(" ");

describe("button colors", () => {
  it("fills only the main action; the others share the control look", () => {
    expect(classes({})).toEqual(expect.arrayContaining(["bg-primary", "text-primary-foreground"]));
    for (const variant of ["outline", "ghost", "circular"] as const) {
      expect(classes({ variant }), variant).toEqual(expect.arrayContaining(["bg-control", "text-control-foreground", "hover:bg-control-hover"]));
    }
    for (const variant of ["link", "toolbar"] as const) {
      expect(classes({ variant }).filter((name) => name.startsWith("bg-")), variant).toEqual([]);
    }
  });

  it("shows toolbar buttons as controls until they are active", () => {
    for (const isActive of [undefined, false]) {
      expect(classes({ variant: "circular", isActive })).toEqual(expect.arrayContaining(["bg-control", "text-control-foreground"]));
    }
    const active = classes({ variant: "circular", isActive: true });
    expect(active).toEqual(expect.arrayContaining(["bg-primary", "text-primary-foreground"]));
    expect(active).not.toContain("bg-control");
  });
});
