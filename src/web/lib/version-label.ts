import { t } from "@lingui/core/macro";
import * as shared from "src/lib/version-label";

// Localized versions of src/lib/version-label (shared with the worker, so it
// can't use Lingui). Custom labels and import source ids are shown as they are;
// only the built-in fallbacks are translated.
type VersionLabelInput = Parameters<typeof shared.versionLabel>[0];

export function versionLabel(version: VersionLabelInput): string {
  if (version.label || version.importSourceId) return shared.versionLabel(version);
  if (version.isOfficial || version.isCurrent) return t`Official version`;
  const number = version.versionNumber ?? 1;
  return t`Version ${number}`;
}

export function versionBadgeLabel(version: VersionLabelInput): string {
  return version.isOfficial || version.isCurrent
    ? t({ message: "Official", comment: "Badge for the official version of a song" })
    : versionLabel(version);
}
