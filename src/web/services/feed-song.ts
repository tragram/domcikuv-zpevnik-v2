import { t } from "@lingui/core/macro";
import { queryOptions } from "@tanstack/react-query";
import type { API } from "src/worker/api-client";
import type { SongDataApi } from "src/lib/contracts/api-types";
import type { SessionSyncState } from "src/lib/contracts/session-sync";
import { SongData } from "src/lib/songData";
import { handleApiResponse } from "src/lib/contracts/jsend";
import { songQueryKeys } from "./song-query-keys";

export function feedSongQueryOptions(api: API, state?: Pick<SessionSyncState, "songId" | "versionId" | "versionRevision">) {
  const songId = state?.songId;
  const versionId = state?.versionId;
  return queryOptions({
    queryKey: songQueryKeys.feedSheet(songId, versionId, state?.versionRevision),
    enabled: !!songId,
    refetchOnMount: "always",
    queryFn: async () => {
      const response = versionId
        ? await api.songs.fetch[":songId"][":versionId"].$get({ param: { songId: songId!, versionId } })
        : await api.songs.fetch[":id"].$get({ param: { id: songId! } });
      const sheet = await handleApiResponse<{ data: SongDataApi }>(response);
      if (state?.versionRevision != null && sheet.versionRevision !== state.versionRevision)
        throw new Error(t`Waiting for the host to refresh this sheet`);
      return sheet;
    },
    select: (data: SongDataApi): SongData => new SongData(data),
    staleTime: 1000 * 60 * 10,

  });
}
