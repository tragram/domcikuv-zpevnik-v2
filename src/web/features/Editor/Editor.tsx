import { Link } from "@tanstack/react-router";
import { Button } from "~/components/ui/button";
import {
  CircleCheck,
  ExternalLink,
  FileInput,
  House,
  Languages,
  LayoutDashboard,
  ListChecks,
  Music,
  Plus,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  normalizeWhitespace,
  parseChordPro,
  parseMetadata,
  replaceRepetitions,
} from "src/lib/chordpro";
import { UserData, useUserData } from "src/web/hooks/use-user-data";
import { useIsOnline } from "src/web/hooks/use-is-online";
import { toast } from "sonner";
import type { MessageDescriptor } from "@lingui/core";
import { msg, t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";

import useLocalStorageState from "use-local-storage-state";
import { canBeEnglish, convertChords, looksEnglish } from "src/lib/chords";
import { convertToChordPro, isConvertibleFormat } from "src/lib/chords2chordpro";
import { errorMessage } from "~/lib/error-message";
import { cn } from "~/lib/utils";
import { holdAppReload } from "~/services/app-updates";
import { autofillChordpro, reviewSheet } from "~/services/editor-service";
import { SongData } from "src/lib/songData";
import { EditorState } from "~/types/types";
import "../SongView/SongView.css";
import { transposeDraft } from "./transpose-draft";
import CollapsibleMainArea from "./components/CollapsibleMainArea";
import { useEditorValidation } from "./components/use-editor-validation";
import ContentEditor, { ContentEditorRef } from "./ContentEditor";
import "./Editor.css";
import { DEFAULT_EDITOR_SETTINGS, EditorSettings } from "./EditorSettings";
import EditorToolbar, { type SavedSubmission } from "./EditorToolbar";
import { editorStateFromSong, withContent } from "./editor-state";
import MetadataEditor from "./MetadataEditor";
import { tidySheet } from "./sheet-review";
import type { AiEdit } from "./components/AiReviewPanel";
import Preview from "./Preview";
import {
  getEditorBackupKey,
  getEditorStateKey,
  readMatchingLegacyDraft,
} from "./editor-storage";

/** What a person can edit; the rest of the state only describes the opened version. */
const EDITED_FIELDS = [
  "title", "artist", "language", "chordpro", "label", "description", "key", "capo",
  "range", "startMelody", "tempo", "timeSignature", "youtubeId",
] as const satisfies readonly (keyof EditorState)[];

// Fields are compared as text: a draft loaded after a reload has lost its empty
// fields, and inputs turn numbers into text.
const editorStatesEqual = (a: EditorState, b: EditorState): boolean =>
  EDITED_FIELDS.every((field) => String(a[field] ?? "") === String(b[field] ?? ""));

const isAutofillable = (text: string): boolean => {
  const hasAnyChords = /\[[A-H][^\]]*\]/.test(text);
  if (!hasAnyChords) return false;

  const sectionSplitRegex =
    /(\{(?:sov|start_of_verse|soc|start_of_chorus|sob|start_of_bridge|soi|start_of_interlude|v|c|b|verse|chorus|bridge|interlude)(?:[\s:][^}]*)?\})/i;
  const parts = text.split(sectionSplitRegex);

  for (let i = 1; i < parts.length; i += 2) {
    const content = parts[i + 1];
    if (!content) continue;

    const hasLyrics = content.trim().length > 0;
    const hasChordsInSection = /\[[A-H][^\]]*\]/.test(content);

    if (hasLyrics && !hasChordsInSection) {
      return true;
    }
  }

  return false;
};

const hasOriginalImportContent = (
  songData?: SongData,
  currentContent?: string,
): boolean => {
  const original = songData?.importOriginalContent ?? songData?.sourceAttribution?.originalContent;
  return !!original && currentContent !== original;
};

export interface SmartFeature {
  id: string;
  label: MessageDescriptor;
  loadingLabel: React.ReactNode;
  icon: React.ElementType;
  description: React.ReactNode;
  disabledReason: React.ReactNode;
  // When true, the feature is hidden entirely from non-trusted users rather
  // than shown disabled (matches the server-side trusted gate on its endpoint).
  requiresTrust?: boolean;
  /** Hidden from everyone but admins, whose endpoint it uses. */
  requiresAdmin?: boolean;
  check: (content: string, user: UserData, songData?: SongData) => boolean;
}

export interface EvaluatedFeature extends SmartFeature {
  isEnabled: boolean;
  /** The suggested next step. */
  isHighlighted?: boolean;
}

const AI_FEATURES = ["autofill_chords", "review_sheet"];

const SMART_FEATURES: SmartFeature[] = [
  {
    id: "review_sheet",
    label: msg`Tidy Up with AI`,
    loadingLabel: <Trans>Tidying up...</Trans>,
    icon: WandSparkles,
    requiresAdmin: true,
    check: (content: string) => !!content.trim() && !isConvertibleFormat(content),
    description: (
      <Trans>
        AI fixes the sections, repeats, line breaks and leftovers from other
        websites. It takes about half a minute and you check the result before
        using it.
      </Trans>
    ),
    disabledReason: <Trans>Add the song’s text and convert it to ChordPro first.</Trans>,
  },
  {
    id: "show_external_original",
    label: msg`Show Original Content`,
    loadingLabel: <Trans>Loading...</Trans>,
    icon: ExternalLink,
    check: (content: string, user: UserData, songData?: SongData) =>
      hasOriginalImportContent(songData, content),
    description: (
      <Trans>Click to view the original content from the source website.</Trans>
    ),
    disabledReason: <Trans>This song was not imported from a different source.</Trans>,
  },
  {
    id: "convert_to_chordpro",
    label: msg`Convert to ChordPro`,
    loadingLabel: <Trans>Converting...</Trans>,
    icon: FileInput,
    check: (content: string, _user: UserData) => isConvertibleFormat(content),
    description: (
      <>
        <Trans>
          When importing songs from other sources, chords are often in separate
          lines above the lyrics. This will format them into the inline ChordPro
          format used by this website.
        </Trans>
        <br />
        <br />
        <strong><Trans>For best results:</Trans></strong>
        <ul className="list-disc pl-4">
          <li><Trans>Place chords precisely above the syllable where they belong.</Trans></li>
          <li><Trans>Indicate separate sections by blank lines.</Trans></li>
          <li><Trans>Use Ctrl+Z to go back and adjust if necessary.</Trans></li>
        </ul>
      </>
    ),
    disabledReason: (
      <Trans>The content is already in ChordPro format or no convertible chords were detected.</Trans>
    ),
  },
  {
    id: "convert_english_chords",
    label: msg`Convert English Chord Names`,
    loadingLabel: <Trans>Converting...</Trans>,
    icon: Languages,
    check: (content: string) => canBeEnglish(content),
    description: (
      <Trans>
        English sheets write B for our H and Bb for our B. This renames the
        chords, so that they sound right.
      </Trans>
    ),
    disabledReason: (
      <Trans>There is no B chord, or the sheet already uses H.</Trans>
    ),
  },
  {
    id: "autofill_chords",
    label: msg`Autofill Missing Chords`,
    loadingLabel: <Trans>Filling...</Trans>,
    icon: Sparkles,
    requiresTrust: true,
    check: (content: string) => isAutofillable(content),
    description: <Trans>Use AI to generate chords in sections where they are missing.</Trans>,
    disabledReason: <Trans>No missing chords detected in lyrics sections.</Trans>,
  },
];

interface EditorProps {
  songData?: SongData;
  versionId?: string;
}

// `versionId` is absent on receipts stored in history by older builds.
type Receipt = Omit<SavedSubmission, "versionId"> & { versionId?: string; editorKey: string };

const SubmissionReceipt = ({ receipt, isAdmin, onAddNew }: {
  receipt: Receipt;
  isAdmin: boolean;
  onAddNew: () => void;
}) => (
  <main className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-6 p-4 text-center">
    <div className="space-y-2">
      <CircleCheck className="mx-auto size-12 text-primary" aria-hidden />
      <h1 className="text-2xl font-bold">
        {receipt.pending ? <Trans>Changes submitted for approval</Trans> : <Trans>Song saved</Trans>}
      </h1>
      <p className="text-muted-foreground"><Trans>What would you like to do next?</Trans></p>
    </div>
    <nav className="flex w-full flex-col gap-2">
      <Button asChild>
        <Link
          to="/song/$songId"
          params={{ songId: receipt.songId }}
          search={receipt.versionId ? { version: receipt.versionId } : {}}
        >
          <Music /><Trans>Open the song</Trans>
        </Link>
      </Button>
      <Button asChild variant="outline">
        <Link to="/edit" onClick={onAddNew}>
          <Plus /><Trans>Add a new song</Trans>
        </Link>
      </Button>
      {isAdmin && (
        <Button asChild variant="outline">
          <Link to="/admin"><LayoutDashboard /><Trans>Back to admin dashboard</Trans></Link>
        </Button>
      )}
      {!isAdmin && (
        <Button asChild variant="outline">
          <Link to="/submissions"><ListChecks /><Trans>View my submissions</Trans></Link>
        </Button>
      )}
      <Button asChild variant="outline">
        <Link to="/"><House /><Trans>Go to song list</Trans></Link>
      </Button>
    </nav>
  </main>
);

const Editor: React.FC<EditorProps> = ({ songData, versionId }) => {
  const contentEditorRef = useRef<ContentEditorRef>(null);
  const { userData } = useUserData();
  const isOnline = useIsOnline();
  const editorStateKey = getEditorStateKey(songData?.id, versionId);

  // Revalidation refreshes the base; an existing local draft retains its own token.
  const defaultEditorState = useMemo(() => editorStateFromSong(songData, versionId), [songData, versionId]);

  // Persist only a genuine in-progress draft (`null` = "no draft"). When there
  // is no draft the editor mirrors `defaultEditorState`, which tracks the live
  // `songData`, so a just-submitted (or revalidated) version shows up on its
  // own. Previously the hook seeded itself from `songData` once and froze that
  // snapshot — and re-persisted it to storage on clear — so after submitting an
  // edit, reopening the editor served the stale pre-edit version.
  const [draft, setDraft, { isPersistent }] = useLocalStorageState<EditorState | null>(
    editorStateKey,
    {
      defaultValue: () =>
        readMatchingLegacyDraft(songData?.id, versionId) ?? null,
    },
  );
  const draftNeedsStorage = draft !== null && !isPersistent;
  useLayoutEffect(() => {
    if (draftNeedsStorage) return holdAppReload();
  }, [draftNeedsStorage]);
  const obsoleteDraft = !!versionId && !!draft && draft.expectedRevision == null;
  useEffect(() => {
    if (obsoleteDraft) setDraft(null);
  }, [obsoleteDraft, setDraft]);
  const editorState = obsoleteDraft ? defaultEditorState : draft ?? defaultEditorState;
  const setEditorState = useCallback(
    (update: EditorState | ((prev: EditorState) => EditorState)) => {
      setDraft((prev) =>
        typeof update === "function"
          ? update(prev ?? defaultEditorState)
          : update,
      );
    },
    [setDraft, defaultEditorState],
  );

  const [editorSettings, setEditorSettings] =
    useLocalStorageState<EditorSettings>("editor/settings", {
      defaultValue: () => DEFAULT_EDITOR_SETTINGS,
    });

  const [isProcessing, setIsProcessing] = useState(false);
  const [pendingAiEdit, setPendingAiEdit] = useState<AiEdit | null>(null);
  // Field errors stay hidden while the user is still editing; only surface
  // them (red borders) once they've tried to submit.
  const [receipt, setReceipt] = useState<Receipt | undefined>(
    () => window.history.state?.editorReceipt,
  );
  const [submitAttempted, setSubmitAttempted] = useState(false);
  // Editor doesn't unmount between songs (e.g. navigating from one song's
  // edit page straight to another's), so reset explicitly on identity change
  // rather than relying on stale state from the previous song.
  const openEditorKey = useRef(editorStateKey);
  useEffect(() => {
    openEditorKey.current = editorStateKey;
    setSubmitAttempted(false);
    setPendingAiEdit(null);
  }, [editorStateKey]);

  // Notify once per song/version when we're showing a leftover local draft
  // instead of the live version, so the user isn't silently editing stale
  // content without realizing a newer version exists.
  const draftToastKeyRef = useRef<string | null>(null);
  const canReloadSong = Boolean(songData);
  useEffect(() => {
    if (!canReloadSong) return;
    if (draftToastKeyRef.current === editorStateKey) return;
    draftToastKeyRef.current = editorStateKey;
    if (draft !== null) {
      toast.info(t`Loaded your unsaved draft. Use “Reload song” to load the current version.`);
    }
  }, [canReloadSong, editorStateKey, draft]);

  const evaluatedFeatures: EvaluatedFeature[] = useMemo(() => {
    const canUseTrustedFeatures = userData?.profile.isTrusted || userData?.profile.isAdmin;
    return SMART_FEATURES.filter(
      // Trust-gated features are hidden from non-trusted users entirely
      // (rather than shown disabled), matching the server-side gate.
      (f) => (!f.requiresTrust || canUseTrustedFeatures) &&
        (!f.requiresAdmin || userData?.profile.isAdmin),
    ).map((f) => {
      const isEnabled = f.check(editorState.chordpro, userData, songData);
      const isHighlighted = f.id === "review_sheet" && songData?.versionStatus === "pending";
      // AI needs the server — unavailable offline. Local features
      // (convert, transpose, show-original) keep working.
      if (AI_FEATURES.includes(f.id) && !isOnline) {
        return {
          ...f,
          isEnabled: false,
          disabledReason: (
            <Trans>You’re offline — AI needs an internet connection.</Trans>
          ),
        };
      }
      return { ...f, isEnabled, isHighlighted };
    });
  }, [editorState.chordpro, userData, songData, isOnline]);

  const backupEditorState = useCallback(
    (editorState: EditorState) => {
      if (!editorStatesEqual(editorState, defaultEditorState as EditorState)) {
        localStorage.setItem(
          getEditorBackupKey(editorStateKey),
          JSON.stringify(editorState),
        );
      }
    },
    [defaultEditorState, editorStateKey],
  );

  const loadBackupState = useCallback(() => {
    const backup = localStorage.getItem(getEditorBackupKey(editorStateKey));
    const legacyBackup = readMatchingLegacyDraft(
      songData?.id,
      versionId,
      true,
    );
    let restored: EditorState | null | undefined;
    try {
      restored = backup ? JSON.parse(backup) as EditorState : legacyBackup;
    } catch (error) {
      console.error("Unreadable editor backup:", error);
    }
    if (!restored || (versionId && restored.expectedRevision == null)) {
      if (backup) localStorage.removeItem(getEditorBackupKey(editorStateKey));
      toast.info(t`There’s nothing to bring back.`);
      return;
    }
    setEditorState(restored);
    setSubmitAttempted(false);
  }, [editorStateKey, setEditorState, songData?.id, versionId]);

  const handleBackupAndInitialize = useCallback(() => {
    backupEditorState(editorState);
    setDraft(null);
    setSubmitAttempted(false);
  }, [backupEditorState, editorState, setDraft]);

  const handleChordproUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const content = e.target?.result as string;
        if (!content?.trim()) {
          toast.error(t`The file is empty`);
          return;
        }

        let parsed: ReturnType<typeof parseChordPro>;
        try {
          parsed = parseChordPro(content);
        } catch (error) {
          console.error("Parsing the uploaded file failed:", error);
          toast.error(t`Couldn’t read the file`);
          return;
        }
        backupEditorState(editorState);
        // An empty directive keeps the current value.
        const metadata = Object.fromEntries(
          Object.entries(parsed.metadata).filter(([, value]) => value !== ""),
        );
        setEditorState((prev) => withContent(prev, parsed.chordpro, metadata, !songData));
      };
      reader.onerror = () => {
        console.error("Reading the uploaded file failed:", reader.error);
        toast.error(t`Couldn’t read the file`);
      };
      reader.readAsText(file);
    }
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const onUploadClick = () => {
    fileInputRef.current?.click();
  };

  const updateMetadata = (field: keyof EditorState, value: string) => {
    setEditorState((prev) => ({
      ...prev,
      [field]: value,
      ...(field === "language" && { languageGuessed: false }),
    }));
  };

  const extractedMetadata = useMemo(
    () => parseMetadata(editorState.chordpro),
    [editorState.chordpro],
  );

  const updateContent = (content: string) => {
    const extracted = parseMetadata(content);
    setEditorState((prev) => withContent(prev, content, extracted, !songData));
  };

  const convertEnglishChords = useCallback(() => {
    setEditorState((prev) => {
      const chordpro = convertChords(prev.chordpro, "english", "czech");
      return { ...prev, ...parseMetadata(chordpro), chordpro };
    });
  }, [setEditorState]);

  const chordsLookEnglish = useMemo(
    () => looksEnglish(editorState.chordpro),
    [editorState.chordpro],
  );
  useEffect(() => {
    if (!chordsLookEnglish) return;
    const offer = toast.info(t`The chords look English`, {
      description: t`Here, B means B flat and H means the English B. Convert the names?`,
      duration: 20_000,
      action: { label: t`Convert`, onClick: convertEnglishChords },
    });
    return () => void toast.dismiss(offer);
  }, [chordsLookEnglish, convertEnglishChords]);

  const transpose = (steps: -1 | 1) => {
    try {
      const next = transposeDraft(editorState, steps);
      if (next.chordpro !== editorState.chordpro) {
        contentEditorRef.current?.replaceContentWithUndo(next.chordpro);
      }
      setEditorState(next);
    } catch (error) {
      console.error("Transpose failed:", error);
      toast.error(t`Couldn’t transpose the song`, { description: errorMessage(error) });
    }
  };

  const executeFeature = async (feature: SmartFeature) => {
    const featureId = feature.id;
    const previousContent = editorState.chordpro;
    let newContent = editorState.chordpro;

    try {
      if (featureId === "show_external_original") {
        const original = songData?.importOriginalContent ?? songData?.sourceAttribution?.originalContent;
        if (original === undefined) return;
        newContent = original;
        if (newContent !== editorState.chordpro) {
          contentEditorRef.current?.replaceContentWithUndo(newContent);
        }
      } else if (featureId === "convert_to_chordpro") {
        newContent = normalizeWhitespace(
          replaceRepetitions(convertToChordPro(editorState.chordpro)),
        );
        if (newContent !== editorState.chordpro) {
          contentEditorRef.current?.replaceContentWithUndo(newContent);
        }
      } else if (featureId === "convert_english_chords") {
        convertEnglishChords();
      } else if (featureId === "autofill_chords") {
        setIsProcessing(true);
        newContent = await autofillChordpro(editorState.chordpro);

        if (newContent !== editorState.chordpro) {
          if (openEditorKey.current !== editorStateKey) return; // another song was opened
          setPendingAiEdit({ originalContent: previousContent, newContent });
        } else {
          toast.info(t`The AI found no chords to add.`);
        }
      } else if (featureId === "review_sheet") {
        setIsProcessing(true);
        const { language } = editorState;
        const review = await reviewSheet(tidySheet(previousContent, language));
        if (openEditorKey.current !== editorStateKey) return; // another song was opened
        newContent = tidySheet(review.chordpro, language); // the AI adds chords too
        if (newContent === previousContent && review.notes.length === 0) {
          toast.info(t`The AI found nothing to tidy up.`);
        } else {
          setPendingAiEdit({
            originalContent: previousContent,
            newContent,
            notes: review.notes,
            language,
          });
        }
      }
    } catch (error) {
      console.error(`Feature ${featureId} failed:`, error);
      toast.error(
        featureId === "autofill_chords"
          ? t`Couldn’t fill in the missing chords`
          : featureId === "review_sheet"
          ? t`Couldn’t tidy up the sheet`
          : t`Couldn’t change the song’s text`,
        { description: errorMessage(error) },
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const { isValid, validationErrors, fieldErrors } =
    useEditorValidation(editorState);

  const hasIllustration = !!songData?.currentIllustration;

  // Admins can approve any pending submission without changing its content.
  // Approval never changes who is credited as the version's author.
  const isApprovingSubmission =
    !!userData?.profile.isAdmin && songData?.versionStatus === "pending";

  const toolbarTop = true;
  const finishSubmission = (saved: SavedSubmission) => {
    setDraft(null);
    setSubmitAttempted(false);
    const confirmed = { ...saved, editorKey: editorStateKey };
    // Keep the confirmation on this history entry, so it survives a
    // coordinated app reload and coming back here with the browser's Back.
    window.history.replaceState({ ...window.history.state, editorReceipt: confirmed }, "");
    setReceipt(confirmed);
  };

  const canBeSubmitted =
    (isApprovingSubmission ||
      !editorStatesEqual(editorState, defaultEditorState)) &&
    isValid;

  if (receipt?.editorKey === editorStateKey) {
    return (
      <SubmissionReceipt
        receipt={receipt}
        isAdmin={!!userData?.profile.isAdmin}
        onAddNew={() => setReceipt(undefined)}
      />
    );
  }
  return (
    <div className="editor-root flex flex-col relative h-fit gap-4 xl:gap-8 min-w-62.5">
      {toolbarTop && (
        <EditorToolbar
          editorState={editorState}
          songData={songData}
          versionId={versionId}
          toolbarTop={toolbarTop}
          canBeSubmitted={!!canBeSubmitted}
          isApprovalMode={isApprovingSubmission}
          onBackupAndInitialize={handleBackupAndInitialize}
          validationErrors={validationErrors}
          onLoadBackup={loadBackupState}
          onSubmitSuccess={finishSubmission}
          onAttemptSubmit={() => setSubmitAttempted(true)}
          userData={userData}
          onUploadClick={onUploadClick}
          editorSettings={editorSettings}
        />
      )}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleChordproUpload}
        className="hidden"
        accept=".pro,.chordpro"
      />
      <div
        className={cn(
          "flex flex-col md:flex-row w-full h-fit md:h-full overflow-hidden",
        )}
      >
        <div
          className={cn(
            "flex flex-col md:flex-row h-full w-full gap-4 p-4 xl:gap-8 xl:p-8 overflow-auto",
            toolbarTop ? "!pt-0" : "!pb-0",
          )}
        >
          <CollapsibleMainArea
            panelId="Metadata"
            title={<Trans>Metadata</Trans>}
            className="basis-[20%] xl:basis-[24%] md:max-w-[28rem]"
          >
            <MetadataEditor
              editingSongId={songData?.id}
              defaultMetadata={defaultEditorState}
              metadata={editorState}
              extractedMetadata={extractedMetadata}
              updateMetadata={updateMetadata}
              editorSettings={editorSettings}
              onSettingsChange={setEditorSettings}
              userData={userData}
              fieldErrors={submitAttempted ? fieldErrors : {}}
              hasIllustration={hasIllustration}
              features={evaluatedFeatures}
              isProcessing={isProcessing}
              onTranspose={transpose}
              onExecuteFeature={executeFeature}
            />
          </CollapsibleMainArea>
          <CollapsibleMainArea panelId="Editor" title={<Trans>Editor</Trans>} className={"basis-[40%] "}>
            <ContentEditor
              ref={contentEditorRef}
              editorContent={editorState.chordpro}
              language={editorState.language}
              setEditorContent={updateContent}
              pendingAiEdit={pendingAiEdit}
              isProcessing={isProcessing}
              onAcceptAiEdit={(editedContent) => {
                // Do not rely on CodeMirror's programmatic replacement to
                // trigger onChange: accepting the dialog unmounts it in the
                // same React update. Persist the reviewed text explicitly.
                updateContent(editedContent);
                contentEditorRef.current?.replaceContentWithUndo(editedContent);
                setPendingAiEdit(null);
              }}
              onRejectAiEdit={() => setPendingAiEdit(null)}
            />
          </CollapsibleMainArea>
          <CollapsibleMainArea panelId="Preview" title={<Trans>Preview</Trans>} className={"basis-[40%]"}>
            <Preview editorState={editorState} />
          </CollapsibleMainArea>
        </div>
      </div>
      {!toolbarTop && (
        <EditorToolbar
          editorState={editorState}
          songData={songData}
          versionId={versionId}
          toolbarTop={toolbarTop}
          canBeSubmitted={!!canBeSubmitted}
          isApprovalMode={isApprovingSubmission}
          validationErrors={validationErrors}
          onBackupAndInitialize={handleBackupAndInitialize}
          onLoadBackup={loadBackupState}
          onAttemptSubmit={() => setSubmitAttempted(true)}
          onSubmitSuccess={finishSubmission}
          userData={userData}
          onUploadClick={onUploadClick}
          editorSettings={editorSettings}
        />
      )}
    </div>
  );
};

export default Editor;
