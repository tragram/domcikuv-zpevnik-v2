import { createFileRoute, notFound } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { z } from "zod/mini";
import { NotFound } from "~/components/NotFound";

// All dev tools live on this one page. In a build the condition is false, so
// the import is dropped and none of their code ships (ci.yml checks that).
const DevTools = import.meta.env.DEV ? lazy(() => import("~/features/DevTools/DevTools")) : NotFound;

export const Route = createFileRoute("/dev")({
  validateSearch: z.object({
    tool: z.catch(z.optional(z.enum(["theme", "samples", "colors", "tempo", "keys", "commands"])), undefined),
  }),
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  component: DevPage,
  ssr: false,
});

function DevPage() {
  return (
    <Suspense>
      <DevTools />
    </Suspense>
  );
}
