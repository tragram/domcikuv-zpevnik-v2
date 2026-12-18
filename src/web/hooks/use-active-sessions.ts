import { queryOptions } from "@tanstack/react-query";
import { fetchActiveSessions } from "~/services/user-service";

export const activeSessionsQueryOptions = () =>
  queryOptions({
    queryKey: ["activeSessions"],
    queryFn: fetchActiveSessions,
    // Short: a session someone just started should show up promptly. The
    // endpoint is a single indexed D1 read, so frequent refetches are cheap.
    staleTime: 10_000,
  });
