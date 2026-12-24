import { t } from "@lingui/core/macro";
import { toast } from "sonner";

export const showLoginExpired = () =>
  toast.info(t`Your login has expired. Log in again to save changes to your songbook.`, {
    id: "login-expired",
    action: { label: t`Log in`, onClick: () => window.location.assign("/login") },
  });
