import { createFileRoute, notFound } from "@tanstack/react-router";
import { SwatchPage } from "~/features/Swatches/SwatchPage";

// Dev-only colour tuning page; a 404 in production builds.
export const Route = createFileRoute("/swatches")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  component: SwatchPage,
  ssr: false,
});
