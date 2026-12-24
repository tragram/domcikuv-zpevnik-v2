import { t } from "@lingui/core/macro";
import { toast } from "sonner";
import { logoutUser } from "./auth-client";
import { errorMessage } from "./error-message";
import { queryClient } from "./query-client";
import { countUnsentChanges } from "./songbook-changes";

/** Logs out, but asks first if that would lose changes that couldn't be sent. */
export async function logOut(onLoggedOut?: () => void, loseChanges = false) {
  try {
    if (!loseChanges && await countUnsentChanges(queryClient)) {
      toast.warning(t`Some changes to your songbook haven’t been saved yet. If you log out now, you’ll lose them.`, {
        id: "unsent-changes",
        duration: Infinity,
        action: { label: t`Log out anyway`, onClick: () => void logOut(onLoggedOut, true) },
        cancel: { label: t`Cancel`, onClick: () => {} },
      });
      return;
    }
    await logoutUser();
    onLoggedOut?.();
  } catch (error) {
    console.error("Sign-out failed:", error);
    toast.error(t`Couldn’t log out`, { description: errorMessage(error) });
  }
}
