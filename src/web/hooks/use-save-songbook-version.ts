import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { t } from "@lingui/core/macro";
import { changeSongbook, getSongbook } from "~/lib/songbook-changes";

/** Saves a version to the songbook, adding the song if it isn't there, and opens it. */
export function useSaveSongbookVersion(songId: string, userId?: string) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const router = useRouter();

  return async (versionId: string) => {
    if (!userId) return;
    const isMissing = getSongbook(queryClient, userId)?.every((entry) => entry.songId !== songId);
    void changeSongbook(queryClient, userId, { songId, kind: isMissing ? "add" : "edit", pinnedVersionId: versionId });
    await navigate({ to: "/song/$songId", params: { songId }, search: {} });
    await router.invalidate();
    toast.success(t`Version saved to your songbook`);
  };
}
