import { createFileRoute, Outlet } from "@tanstack/react-router";
import { z } from "zod/mini";

export const Route = createFileRoute("/edit")({
  component: Layout,
  // `from=admin` marks an editor opened from the admin dashboard, so the
  // post-submit screen can offer a way back there.
  validateSearch: z.object({
    from: z.optional(z.literal("admin")),
  }),
});

function Layout() {
  return <Outlet />;
}
