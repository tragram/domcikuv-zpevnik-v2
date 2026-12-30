import { trimPathRight, type AnyRouter } from "@tanstack/react-router";
import { create } from "zustand";

declare module "@tanstack/react-router" {
  interface HistoryState {
    externalImportPreview?: true;
  }
}

interface QueryState {
  query: string;
  /** The query, if it came from the address and the user hasn't searched for anything since. */
  linkedQuery?: string;
  externalSearchTriggered: boolean;
  setQuery: (query: string) => void;
  triggerExternalSearch: () => void;
  endExternalSearch: () => void;
}

export const useQueryStore = create<QueryState>()((set) => ({
  query: "",
  externalSearchTriggered: false,
  setQuery: (query) =>
    set((state) =>
      state.query === query ? state : { query, linkedQuery: undefined, externalSearchTriggered: false },
    ),
  triggerExternalSearch: () => set({ externalSearchTriggered: true, linkedQuery: undefined }),
  endExternalSearch: () =>
    set((state) =>
      state.externalSearchTriggered
        ? { query: "", externalSearchTriggered: false }
        : state,
    ),
}));

export const SCROLL_OFFSET_KEY = "scrollOffset";

/**
 * Follows the address of the song list: `/?search=…` shows that search, and the
 * plain `/` ends it. A search typed by the user isn't in the address and stays.
 */
function applyLinkedSearch(search: unknown) {
  const linkedQuery = typeof search === "string" && search ? search : undefined;
  if (useQueryStore.getState().linkedQuery === linkedQuery) return;
  useQueryStore.setState({ query: linkedQuery ?? "", linkedQuery, externalSearchTriggered: false });
  // Other songs are listed now, so the list starts from the top.
  try {
    localStorage.removeItem(SCROLL_OFFSET_KEY);
  } catch {
    // Storage is blocked; the search still works.
  }
}

const IMPORT_PREVIEW_DURATION_MS = 60_000;

export function trackExternalSearchNavigation(router: AnyRouter) {
  let awaitingImport = false;
  let preview: {
    pathname: string;
    expiresAt: number;
    search: QueryState;
    timer: ReturnType<typeof setTimeout>;
  } | undefined;

  const clearPreview = () => {
    if (!preview) return;
    clearTimeout(preview.timer);
    preview = undefined;
  };

  const expirePreview = () => {
    if (preview?.search === useQueryStore.getState()) {
      preview.search.endExternalSearch();
    }
    clearPreview();
  };

  const beforeLoad = router.subscribe("onBeforeLoad", ({ toLocation }) => {
    const pathname = trimPathRight(toLocation.pathname);

    // Check wall time before rendering in case the browser deferred the timer.
    if (preview && Date.now() >= preview.expiresAt) expirePreview();

    if (pathname === "/") applyLinkedSearch((toLocation.search as { search?: unknown }).search);

    if (pathname === "/" || pathname === "/import") {
      awaitingImport = pathname === "/import";
    } else if (
      pathname !== preview?.pathname &&
      !(awaitingImport && toLocation.state.externalImportPreview)
    ) {
      useQueryStore.getState().endExternalSearch();
      clearPreview();
      awaitingImport = false;
    }
  });

  const onResolved = router.subscribe("onResolved", ({ toLocation }) => {
    if (!awaitingImport || !toLocation.state.externalImportPreview) return;

    awaitingImport = false;
    clearPreview();
    const search = useQueryStore.getState();
    if (!search.externalSearchTriggered) return;
    preview = {
      pathname: trimPathRight(toLocation.pathname),
      expiresAt: Date.now() + IMPORT_PREVIEW_DURATION_MS,
      search,
      timer: setTimeout(expirePreview, IMPORT_PREVIEW_DURATION_MS),
    };
  });

  return () => {
    beforeLoad();
    onResolved();
    clearPreview();
  };
}
