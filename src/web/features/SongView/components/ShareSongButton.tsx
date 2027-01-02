import { Trans, useLingui } from "@lingui/react/macro";
import React from "react";

import { DropdownMenuCheckboxItem } from "~/components/ui/dropdown-menu";
import { CloudSync } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useIsOnline } from "~/hooks/use-is-online";
import { CompactItem, SubtitleWithAction } from "~/components/RichDropdown";
import { FeedStatus } from "../hooks/useSessionSync";
import { UserData } from "src/web/hooks/use-user-data";
import { useEnableShareSessionAfterAuth } from "src/web/hooks/use-enable-share-session-after-auth";
import { useShareSessionToggle } from "../hooks/useShareSessionToggle";

interface ShareSongButtonProps {
  feedStatus: FeedStatus | undefined;
  userData: UserData;
  /** The open song, if there is one. */
  songId?: string;
  /** Opens the nickname dialog. Setting the first nickname also turns sharing on. */
  onEditNickname: () => void;
}

const ShareSongButton: React.FC<ShareSongButtonProps> = ({
  feedStatus,
  userData,
  songId,
  onEditNickname,
}) => {
  const { t } = useLingui();
  const onLine = useIsOnline();
  const showProfileLink = !userData || !!userData.loginExpired;

  const { shareSession, toggleShareSession } = useShareSessionToggle();

  const { scheduleEnable } = useEnableShareSessionAfterAuth(userData);

  const isFollowing = !!feedStatus?.enabled && !feedStatus.isMaster;

  const nickname = userData?.profile.nickname;
  // Sharing is addressed by nickname only.
  const needsNickname = !showProfileLink && !nickname;

  const getDescription = () => {
    if (!onLine) return t`You need to be online to use this feature`;
    if (showProfileLink) return <Trans><span className="underline">Log in</span> to enable this feature</Trans>;
    if (needsNickname) return t`Set a nickname to share`;
    if (feedStatus?.relay?.loopDetected) {
      return t`Relay paused — a master loop was detected`;
    }
    if (feedStatus?.relay?.active) {
      const originator =
        feedStatus.relay.originatorNickname ??
        feedStatus.sessionState?.masterNickname;
      return originator
        ? t`Relaying ${originator}'s session to your own followers`
        : t`Relaying this session to your own followers`;
    }
    if (isFollowing && !shareSession) {
      const host = feedStatus?.sessionState?.masterNickname;
      return host
        ? t`Enable to relay ${host}'s session to your own followers`
        : t`Enable to relay the host's session to your own followers`;
    }
    return (
      <SubtitleWithAction action={<Trans>change</Trans>} onAction={onEditNickname}>
        {shareSession ? `${window.location.host}/feed/${nickname}` : t`Your nickname: ${nickname}`}
      </SubtitleWithAction>
    );
  };

  const content = (
    <CompactItem.Body title={songId ? t`Share current song` : t`Share your session`} subtitle={getDescription()} />
  );

  const wrappedContent =
    onLine && showProfileLink ? (
      <Link
        to="/profile"
        search={{ redirect: songId ? `/song/${songId}` : window.location.pathname }}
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
      checked={shareSession && !needsNickname}
      onCheckedChange={() => {
        if (checkboxDisabled) return;
        if (needsNickname) onEditNickname();
        else void toggleShareSession(!shareSession);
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
