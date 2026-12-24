import { Trans, useLingui } from "@lingui/react/macro";
import React from "react";

import { DropdownMenuCheckboxItem } from "~/components/ui/dropdown-menu";
import { CloudSync } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useIsOnline } from "~/hooks/use-is-online";
import { CompactItem } from "~/components/RichDropdown";
import { FeedStatus } from "../hooks/useSessionSync";
import { UserData } from "src/web/hooks/use-user-data";
import { useEnableShareSessionAfterAuth } from "src/web/hooks/use-enable-share-session-after-auth";
import { useShareSessionToggle } from "../hooks/useShareSessionToggle";

interface ShareSongButtonProps {
  feedStatus: FeedStatus | undefined;
  userData: UserData;
  songId: string;
}

const ShareSongButton: React.FC<ShareSongButtonProps> = ({
  feedStatus,
  userData,
  songId,
}) => {
  const { t } = useLingui();
  const onLine = useIsOnline();
  const showProfileLink = !userData || !!userData.loginExpired;

  const { shareSession, toggleShareSession } = useShareSessionToggle();

  const { scheduleEnable } = useEnableShareSessionAfterAuth(userData);

  const isFollowing = !!feedStatus?.enabled && !feedStatus.isMaster;

  const getDescription = () => {
    if (!onLine) return { text: t`You need to be online to use this feature` };
    if (onLine && showProfileLink)
      return {
        text: (
          <Trans>
            <span className="underline">Log in</span> to enable this feature
          </Trans>
        ),
      };
    if (feedStatus?.relay?.loopDetected) {
      return { text: t`Relay paused — a master loop was detected` };
    }
    if (feedStatus?.relay?.active) {
      const originator =
        feedStatus.relay.originatorNickname ??
        feedStatus.sessionState?.masterNickname;
      return {
        text: originator
          ? t`Relaying ${originator}'s session to your own followers`
          : t`Relaying this session to your own followers`,
      };
    }
    if (isFollowing && !shareSession) {
      const host = feedStatus?.sessionState?.masterNickname;
      return {
        text: host
          ? t`Enable to relay ${host}'s session to your own followers`
          : t`Enable to relay the host's session to your own followers`,
      };
    }
    // Sharing is addressed by nickname only — prompt the user to set one first.
    if (userData && !userData.profile.nickname) {
      return { text: t`Set a nickname (in your profile) to share your session` };
    }
    if (!shareSession) return { text: t`Share your page with others - live` };
    if (shareSession && userData?.profile.nickname) {
      const feedUrl = `${window.location.host}/feed/${userData.profile.nickname}`;
      return {
        text: t`Your session can be viewed at ${feedUrl}`,
      };
    }
    return null;
  };

  const description = getDescription();

  const content = (
    <CompactItem.Body title={t`Share current song`} subtitle={description?.text} />
  );

  const wrappedContent =
    onLine && showProfileLink ? (
      <Link
        to="/profile"
        search={{ redirect: `/song/${songId}` }}
        className="w-full"
        onClick={scheduleEnable}
      >
        {content}
      </Link>
    ) : (
      content
    );

  // Logged-in users can always toggle sharing — including from a feed page,
  // where enabling it starts relaying the viewed session to their followers.
  const checkboxDisabled = !onLine || showProfileLink;
  return (
    <DropdownMenuCheckboxItem
      onSelect={(e) => e.preventDefault()}
      checked={shareSession}
      onCheckedChange={() => {
        if (checkboxDisabled) return;
        toggleShareSession(!shareSession);
      }}
      className={checkboxDisabled ? "opacity-50" : ""}
    >
      <CompactItem.Shell className="w-full">
        <CompactItem.Icon>
          <CloudSync />
        </CompactItem.Icon>
        {wrappedContent}
      </CompactItem.Shell>
    </DropdownMenuCheckboxItem>
  );
};

export default ShareSongButton;
