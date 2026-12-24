import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";
import { t } from "@lingui/core/macro";
import { errorMessage } from "~/lib/error-message";
import { useUserData } from "~/hooks/use-user-data";
import { makeApiRequest } from "src/lib/contracts/jsend";
import { activeSessionsQueryOptions } from "~/hooks/use-active-sessions";
import { useViewSettingsStore } from "./viewSettingsStore";
import client from "src/worker/api-client";

export function useShareSessionToggle() {
  const queryClient = useQueryClient();
  const { userData } = useUserData();
  const shareSession = useViewSettingsStore((state) => state.shareSession);
  const setShareSession = useViewSettingsStore((state) => state.actions.setShareSession);

  const toggleShareSession = useCallback(
    async (checked: boolean) => {
      setShareSession(checked);
      if (!checked && userData) {
        // Sessions are addressed by nickname only; nothing to end without one.
        const masterNickname = userData.profile.nickname;
        if (masterNickname) {
          // Optimistic update
          queryClient.setQueryData(activeSessionsQueryOptions().queryKey, (old) => {
            if (!old) return old;
            return old.filter((s) => s.masterId !== userData.profile.id);
          });

          try {
            await makeApiRequest(() =>
              client.api.session[":masterNickname"].$post({
                param: { masterNickname },
                json: { songId: null },
              }),
            );
          } catch (e) {
            console.error("Failed to end session on backend", e);
            toast.error(t`You stopped sharing, but it may still be listed for a while.`, {
              description: errorMessage(e),
            });
            // Undo the optimistic removal: the list still has the session.
            void queryClient.invalidateQueries({ queryKey: activeSessionsQueryOptions().queryKey });
          }
        }
      }
    },
    [setShareSession, userData, queryClient],
  );

  return { shareSession, toggleShareSession };
}
