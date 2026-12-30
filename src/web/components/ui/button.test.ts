import { describe, expect, it } from "vitest";
import { cn } from "~/lib/utils";
import { buttonVariants } from "./button";

type Options = NonNullable<Parameters<typeof buttonVariants>[0]>;
const classes = (options: Options) => cn(buttonVariants(options)).split(" ");

describe("button colors", () => {
  it("fills only the main action; the others are quiet, also a toggle that is off", () => {
    expect(classes({})).toEqual(expect.arrayContaining(["bg-primary", "text-primary-foreground"]));
    for (const options of [{ variant: "outline" }, { variant: "ghost" }, { isActive: false }] as const) {
      expect(classes(options), JSON.stringify(options)).toEqual(expect.arrayContaining(["bg-card", "text-primary", "hover:bg-accent"]));
      expect(classes(options), JSON.stringify(options)).not.toContain("bg-primary");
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
    expect(active).toContain("bg-brand");
    for (const other of ["bg-control", "text-control-foreground", "bg-primary", "text-primary-foreground"]) expect(active).not.toContain(other);
  });
});
