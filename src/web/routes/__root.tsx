import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { cacheRestored } from "src/web/lib/query-client";
import { CustomError } from "~/components/CustomError";
import { NotFound } from "~/components/NotFound";
import { CATALOG_STALE_TIME, songsQueryOptions } from "~/hooks/use-songDB";
import { RouterContext } from "~/main";
import { sessionQueryOptions } from "../hooks/use-user-data";

let initialChecksStarted = false;

export const Route = createRootRouteWithContext<RouterContext>()({
  notFoundComponent: NotFound,
  errorComponent: CustomError,
  beforeLoad: async ({ context }) => {
    // Ensure the persisted (offline) cache is hydrated before any loader reads it,
    // so a hard reload while offline doesn't race an empty cache (and then fail to
    // fetch). Resolves instantly after the first load; bounded by a timeout so it
    // can never hang the app.
    await cacheRestored;

    // This also runs when a song link preloads on hover/touch, so past the first
    // load dev must not treat the catalog as stale: each hover would refetch it.
    const songsPromise = context.queryClient.prefetchQuery(
      initialChecksStarted
        ? { ...songsQueryOptions(), staleTime: CATALOG_STALE_TIME }
        : songsQueryOptions(),
    );
    // OAuth returns via a full page load and can leave a different cached user.
    if (!initialChecksStarted) {
      initialChecksStarted = true;
      void context.queryClient.prefetchQuery({ ...sessionQueryOptions(), staleTime: 0 });
    }

    // Local D1 can change between reloads. Wait for its catalog in dev so
    // loaders do not capture stale data restored from IndexedDB.
    const cachedSongs = context.queryClient.getQueryData(["songs"]);
    if (!cachedSongs || import.meta.env.DEV) {
      await songsPromise;
    }
  },
  component: () => (
    <>
      <Outlet />
      <ReactQueryDevtools buttonPosition="bottom-left" />
      <TanStackRouterDevtools position="bottom-right" />
    </>
  ),
});
