import { t } from "@lingui/core/macro";
import type { SongData } from "src/lib/songData";
import type { UserData } from "~/hooks/use-user-data";
import type { FeedStatus } from "../hooks/useSessionSync";

import type { VersionSelection } from "src/lib/song-selection";
export type { VersionSelection } from "src/lib/song-selection";

export function getVersionDetails(
  song: SongData,
  userData: UserData | undefined,
  selection?: VersionSelection,
  feedStatus?: FeedStatus,
  resolvedStatus?: SongData["versionStatus"],
) {
  const following = !!feedStatus?.enabled && !feedStatus.isMaster;
  const author = song.versionAuthor;
  const isOwnVersion = !!author && author.id === userData?.profile.id;
  const status = resolvedStatus ?? song.versionStatus;
  const label = song.isCustom
    ? (isOwnVersion ? t`Your version` : t`Custom version`)
    : t`Official version`;

  let reason: string;
  if (following) {
    const host = feedStatus?.sessionState?.masterNickname;
    reason = host
      ? t`Following the version selected by ${host}.`
      : t`Following the version selected by the host.`;
  } else if (selection?.source === "link") {
    reason = t`This link opens a specific version of the song.`;
  } else if (selection?.source === "songbook") {
    const owner = selection.ownerName;
    if (selection.unavailable) {
      reason = owner
        ? t`The version saved in ${owner}'s songbook could not be loaded.`
        : t`The version saved in the owner's songbook could not be loaded.`;
    } else {
      reason = owner
        ? t`Showing the version from ${owner}'s songbook.`
        : t`Showing the version from the owner's songbook.`;
    }
  } else if (selection?.source === "saved") {
    reason = selection.unavailable
      ? t`Your saved version could not be loaded.`
      : t`You saved this version in your songbook.`;
  } else if (selection?.source === "latest" || song.officialVersionId === null) {
    reason = t`Showing the latest published version.`;
  } else {
    reason = song.isCustom
      ? t`You are viewing a different version from the current official one.`
      : t`Showing the current official version of this song.`;
  }

  const notes: string[] = [];
  if (selection?.unavailable) {
    notes.push(song.officialVersionId === null
      ? t`Saved version unavailable; showing the latest published version.`
      : t`Saved version unavailable; showing official.`);
  }

  const canPreview = !following;
  return {
    label,
    reason,
    notes,
    status: status ? versionStatusLabel(status) : undefined,
    author: author
      ? (isOwnVersion ? t({ message: "you", comment: "Shown as 'Author: you'" }) : author.name)
      : undefined,
    canPreview,
    // Previewing another sheet is navigation. Keep the public songbook view
    // read-only; saving a personal choice happens after opening the preview.
    canChoose: !!userData && canPreview && selection?.source !== "songbook",
  };
}

export function versionStatusLabel(status: NonNullable<SongData["versionStatus"]>): string {
  switch (status) {
    case "pending": return t`Awaiting approval`;
    case "published": return t`Published`;
    case "archived": return t`Archived`;
    case "rejected": return t`Not approved`;
    case "deleted": return t`Deleted`;
  }
}
