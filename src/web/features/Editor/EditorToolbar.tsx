import { useQueryClient } from "@tanstack/react-query";
import {
  Link,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import {
  CloudUpload,
  Home,
  RefreshCcw,
  Trash,
  Undo,
  Upload,
  User,
} from "lucide-react";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { normalizeWhitespace, replaceRepetitions } from "src/lib/chordpro";

import { Button } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { errorMessage } from "~/lib/error-message";
import { cn } from "~/lib/utils";
import {
  generateSongIllustration,
  submitSongVersion,
} from "~/services/editor-service";
import { SongData } from "src/lib/songData";
import { EditorState } from "~/types/types";
import DownloadButton from "./components/DownloadButton";
import EditorHelp from "./components/EditorHelp";
import SettingsDropdown from "./components/SettingsDropdown";
import { EditorSettings } from "./EditorSettings";

import { UserData } from "src/web/hooks/use-user-data";
import { useIsOnline } from "src/web/hooks/use-is-online";
import { hasPendingAppUpdate, holdAppReload } from "~/services/app-updates";
import { refreshSongVersions } from "~/services/version-service";
import { OfflineToolbarBadge } from "~/components/OfflineIndicator";
import { EditorSubmitDialog, type EditorSaveChoice } from "./EditorSubmitDialog";

export interface SavedSubmission {
  songId: string;
  versionId: string;
  pending: boolean;
}

interface EditorToolbarProps {
  editorState: EditorState;
  songData?: SongData;
  /** Version opened by the route; authoritative for edit lineage. */
  versionId?: string;
  toolbarTop: boolean;
  canBeSubmitted: boolean;
  /** An admin approving a pending submission: changes optional, "Approve" wording. */
  isApprovalMode?: boolean;
  validationErrors: string[]; // <-- Added validation errors prop
  onBackupAndInitialize: () => void;
  onLoadBackup: () => void;
  onSubmitSuccess: (saved: SavedSubmission) => void;
  onAttemptSubmit?: () => void;
  onUploadClick: () => void;
  userData: UserData;
  editorSettings: EditorSettings;
}

// Helper to strip exactly the metadata directives we auto-parsed
const stripMetadataDirectives = (content: string): string => {
  const keysToStrip = [
    "title",
    "t",
    "artist",
    "capo",
    "key",
    "tempo",
    "time",
    "language",
    "range",
    "startmelody",
  ];

  return content
    .split("\n")
    .filter((line) => {
      const match = line.match(/^\s*\{(?<key>[a-zA-Z]+):\s*(?<value>.*)\}\s*$/);
      if (match && match.groups) {
        return !keysToStrip.includes(match.groups.key.toLowerCase());
      }
      return true;
    })
    .join("\n");
};

const EditorToolbar: React.FC<EditorToolbarProps> = ({
  editorState,
  songData,
  versionId,
  toolbarTop,
  canBeSubmitted,
  isApprovalMode = false,
  validationErrors,
  onBackupAndInitialize,
  onLoadBackup,
  onSubmitSuccess,
  onAttemptSubmit,
  onUploadClick,
  userData,
  editorSettings,
}) => {
  const navigate = useNavigate();
  const router = useRouter();
  const isOnline = useIsOnline();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<{ publish: boolean } | null>(null);
  // Save options in this dialog stay local until the user confirms them.
  useLayoutEffect(() => {
    if (confirmation) return holdAppReload();
  }, [confirmation]);
  const queryClient = useQueryClient();

  const handleLoginRedirect = () => {
    // Drafts belong to a version. Without naming it, the editor could open the
    // one saved in the songbook after the login, and the draft would seem lost.
    const { href } = router.buildLocation({
      to: ".",
      search: (search) => ({ ...search, version: versionId }),
    });
    navigate({ to: "/login", search: { redirect: href } });
  };

  const generateIllustrationInBackground = (songId: string, versionId?: string) => {
    generateSongIllustration(songId, versionId)
      .then(async (response) => {
        if (response.ok) {
          console.log(`Illustration generation started for song ${songId}`);
          toast.info(t`Illustration generation started in background`);
        } else {
          const body = (await response.json().catch(() => null)) as {
            failData?: { message?: string };
            message?: string;
          } | null;
          const message =
            body?.failData?.message ?? body?.message ?? response.statusText;
          console.error("Failed to start illustration generation:", message);
          toast.error(t`Failed to start illustration generation: ${message}`);
        }
      })
      .catch((error) => {
        console.error("Failed to generate illustration:", error);
        toast.error(t`Failed to start illustration generation`);
      });
  };
  const handleSubmit = async (publish = isApprovalMode, choice?: EditorSaveChoice) => {
    setIsSubmitting(true);

    const strippedChordpro = stripMetadataDirectives(editorState.chordpro);

    // Cast directly to EditorState here. This reassures TypeScript that
    // the required fields are definitively populated.
    const parsedState = {
      title: editorState.title,
      artist: editorState.artist,
      language: editorState.language,
      label: choice?.label ?? editorState.label,
      description: choice?.description ?? editorState.description,
      baseVersionId: versionId,
      expectedRevision: editorState.expectedRevision,
      saveMode: choice?.saveMode,
      archivePreviousOnPublish: choice?.archivePreviousOnPublish,
      makeOfficialOnPublish: choice?.makeOfficialOnPublish,
      chordpro: normalizeWhitespace(replaceRepetitions(strippedChordpro)),
    } as EditorState;

    // A persisted draft is user content, not authority over which version is
    // being edited. Always submit against the version selected by the route.
    if (versionId) parsedState.parentId = versionId;

    // Only attach optional fields if they have truthy, non-empty values
    if (editorState.key?.trim()) parsedState.key = editorState.key;
    if (editorState.range?.trim()) parsedState.range = editorState.range;
    if (editorState.startMelody?.trim())
      parsedState.startMelody = editorState.startMelody;
    if (editorState.tempo?.toString().trim())
      parsedState.tempo = String(editorState.tempo);
    if (editorState.timeSignature?.trim())
      parsedState.timeSignature = editorState.timeSignature;
    // Omitted when empty so the server clears it (schema transforms undefined -> null).
    if (editorState.youtubeId?.trim())
      parsedState.youtubeId = editorState.youtubeId;

    if (
      editorState.capo !== undefined &&
      editorState.capo !== null &&
      String(editorState.capo).trim() !== ""
    ) {
      parsedState.capo = Number(editorState.capo);
    }

    const releaseReload = holdAppReload();
    let saved: SavedSubmission | undefined;
    try {
      const response = await submitSongVersion(parsedState, songData?.id, {
        addToFavorites: choice?.addToFavorites,
        publish,
      });

      const version = response.version;
      saved = {
        songId: response.song.id,
        versionId: version.id,
        pending: version.status === "pending",
      };
      const isUpdate =
        new Date(version.createdAt).getTime() !==
        new Date(version.updatedAt).getTime();

      toast.success(
        response.version.status === "pending" ? t`Changes submitted for approval` : isApprovalMode
          ? t`Changes approved and published!`
          : isUpdate
            ? t`Your version of the song was updated!`
            : t`Your version of the song was submitted!`,
      );

      const firstImportedSheetEdit = response.firstImportedSheetEdit;
      if (
        version.status === "published" &&
        (!versionId || version.id !== versionId || publish || firstImportedSheetEdit) &&
        !response.song.currentIllustrationId &&
        userData &&
        // matches the server's adminOrTrustedMiddleware on /illustrations
        (userData.profile.isTrusted || userData.profile.isAdmin) &&
        editorSettings.autoGenerateIllustration
      ) {
        generateIllustrationInBackground(response.song.id, firstImportedSheetEdit ? version.id : undefined);
      }

      // Await + force a refetch (not just "active" queries) so the caches are
      // fresh before the user picks where to go next. The song list +
      // favorites feed buildSongDB (favorites now carries the resolved
      // pinned-draft song); submissions feeds the editor's own drafts list.
      // Without this, ensureQueryData hands back the stale pre-edit version
      // regardless of invalidation.
      // A second tab can stage an update while the editor remains open.
      // Acknowledgement of the write must not wait on that refresh.
      if (await hasPendingAppUpdate()) {
        onSubmitSuccess(saved);
        void refreshSongVersions(queryClient, response.song.id).catch((error) =>
          console.warn("Could not refresh the saved song", error));
        return;
      }
      await refreshSongVersions(queryClient, response.song.id);
      onSubmitSuccess(saved);
    } catch (e) {
      if (saved) {
        onSubmitSuccess(saved);
        console.warn("Could not refresh the song after saving", e);
        return;
      }
      toast.error(t`Something went wrong during submission`, {
        description: errorMessage(e),
      });
    } finally {
      setIsSubmitting(false);
      releaseReload();
    }
  };

  const submitRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key !== "s") return;
      // Never open the browser's own "Save page" dialog.
      event.preventDefault();
      const wrapper = submitRef.current;
      // An open dialog covers the button, so a real click couldn't reach it either.
      if (!wrapper || wrapper.closest('[aria-hidden="true"]') || document.querySelector('[aria-modal="true"]')) return;
      // While the button is disabled, clicking its wrapper still reveals the invalid fields.
      (wrapper.querySelector<HTMLElement>("button:not([disabled])") ?? wrapper).click();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const requestSubmit = (publish = isApprovalMode) => {
    if (songData) setConfirmation({ publish });
    else void handleSubmit(publish);
  };

  return (
    <div
      className={cn(
        "flex flex-wrap w-auto mx-4 xl:mx-8 border-4 border-primary rounded-md max-md:justify-around md:justify-between",
        toolbarTop ? "mt-4 xl:mt-8" : "mb-4 xl:mb-8 ",
      )}
    >
      {/* links */}
      <nav aria-label={t`Site navigation`} className="flex editor-toolbar-links">
        <Button variant="toolbar" asChild>
          <Link to="/">
            <Home />
            <Trans>Home</Trans>
          </Link>
        </Button>
        {!userData ? (
          <Button
            variant="toolbar"
            onClick={handleLoginRedirect}
          >
            <User />
            <Trans>Log in</Trans>
          </Button>
        ) : (
          <Button variant="toolbar" asChild>
            <Link to="/submissions">
              <User />
              <Trans>My edits</Trans>
            </Link>
          </Button>
        )}
        <OfflineToolbarBadge className="self-center" />
      </nav>
      {/* editor actions */}
      <div className="flex editor-toolbar-actions flex-wrap justify-center">
        <EditorHelp />
        <Button
          variant="toolbar"
          onClick={onUploadClick}
        >
          <Trans>Upload ChordPro</Trans>
          <Upload />
        </Button>
        <Button
          variant="toolbar"
          onClick={onBackupAndInitialize}
        >
          {songData ? (
            <>
              <Trans>Reload song</Trans> <RefreshCcw />
            </>
          ) : (
            <>
              <Trans>Clear</Trans> <Trash />
            </>
          )}
        </Button>
        <Button
          variant="toolbar"
          onClick={onLoadBackup}
        >
          {songData ? <Trans>Undo reload</Trans> : <Trans>Undo clear</Trans>}
          <Undo />
        </Button>
        <SettingsDropdown />
      </div>
      {/* "final" actions */}
      <div className="flex justify-center md:justify-end max-lg:flex-wrap max-xl:w-full editor-toolbar-submit">
        <DownloadButton editorState={editorState} />
        {songData?.versionStatus === "pending" && !isApprovalMode && userData?.profile.isTrusted && (songData.submissionIntent !== "update-parent" || userData.submissions.some((v) => v.id === songData.versionParentId)) && <Button variant="toolbar" disabled={isSubmitting || !isOnline || validationErrors.length > 0} onClick={() => requestSubmit(true)}><Trans>Publish draft</Trans></Button>}

        {userData ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span ref={submitRef} tabIndex={0} onClick={() => onAttemptSubmit?.()}>
                <Button
                  isActive
                  className="rounded-none font-semibold"
                  onClick={() => requestSubmit()}
                  disabled={!canBeSubmitted || isSubmitting || !isOnline}
                >
                  {isApprovalMode
                    ? isSubmitting
                      ? <Trans>Approving...</Trans>
                      : <Trans>Approve changes</Trans>
                    : isSubmitting
                      ? <Trans>Submitting...</Trans>
                      : songData ? <Trans>Submit changes</Trans> : <Trans>Submit new song</Trans>}
                  <CloudUpload />
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {/* Offline takes priority: the draft is saved locally, just can't sync. */}
              {!isOnline ? (
                <p>
                  <Trans>
                    You’re offline — your draft is saved locally. Reconnect to
                    submit.
                  </Trans>
                </p>
              ) : validationErrors && validationErrors.length > 0 ? (
                <ul className="list-disc pl-4 space-y-1">
                  {validationErrors.map((error, index) => (
                    <li key={index} className="font-medium">
                      {error}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  {isApprovalMode
                    ? canBeSubmitted
                      ? <Trans>Ready to approve!</Trans>
                      : <Trans>Approve the submission as-is, or make changes first.</Trans>
                    : canBeSubmitted
                      ? <Trans>Ready to submit!</Trans>
                      : <Trans>Make some changes before submitting.</Trans>}
                </p>
              )}
            </TooltipContent>
          </Tooltip>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0}>
                <Button variant="toolbar" disabled>
                  <Trans>Log in to submit</Trans>
                  <CloudUpload />
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              <Trans>Don’t worry, the song data has been saved!</Trans>
            </TooltipContent>
          </Tooltip>
        )}
      </div>
      {confirmation && songData && userData && <EditorSubmitDialog song={songData} state={editorState}
        actor={userData.profile} publishing={confirmation.publish} submitting={isSubmitting}
        onClose={() => setConfirmation(null)} onConfirm={(choice) => void handleSubmit(confirmation.publish, choice)} />}
    </div>
  );
};

export default EditorToolbar;
