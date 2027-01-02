import { Link } from "@tanstack/react-router";
import {
  ChevronDown,
  Layers,
  Music2,
  Play,
  SlidersHorizontal,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState, type ReactNode, type FC } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import useLocalStorageState from "use-local-storage-state";

import { UserData } from "src/web/hooks/use-user-data";
import { formatArtists } from "src/lib/artists";
import { FEATURED_IN_TAGS, normalizeTags, parseTags } from "src/lib/song-tags";
import { parseYoutubeId } from "src/lib/youtube";
import { SONG_LANGUAGES } from "src/lib/song-types";
import { metronomeBeatNote } from "src/lib/time-signature";
import NoteGlyph from "~/components/NoteGlyph";
import SelectOrEditList from "~/components/SelectOrEditList";
import { Button } from "~/components/ui/button";
import { useSongDB } from "~/hooks/use-songDB";
import { songLanguageName } from "~/lib/i18n";
import { EditorState } from "~/types/types";
import { guessKey } from "../SongView/utils/guessKey";
import { ArtistFields } from "./components/ArtistFields";
import MetadataField from "./components/MetadataField";
import { VersionDetailsFields } from "./components/VersionDetailsFields";
import YoutubeField from "./components/YoutubeField";
import { TagsField } from "./components/TagsField";
import TapTempo from "./components/TapTempo";
import TransposeControl from "./components/TransposeControl";
import SmartFeatures from "./components/SmartFeatures";
import type { EvaluatedFeature, SmartFeature } from "./Editor";
import EditorSettingsComponent, { EditorSettings } from "./EditorSettings";
import { indexEditorCatalog } from "./editor-catalog";

// Playful Czech example values, deliberately the same in every UI language.
const EXAMPLE_ARTIST = "František Omáčka";
const EXAMPLE_TITLE = "Apassionata v F";
const EXAMPLE_FILM = "Ať žijí duchové";
const EXAMPLE_ORIGINAL = "Sugar Town";

const KNOWN_LANGUAGES = SONG_LANGUAGES.filter((language) => language !== "all");

interface MetadataEditorProps {
  editingSongId?: string;
  defaultMetadata: EditorState;
  metadata: EditorState;
  extractedMetadata: Partial<EditorState>;
  fieldErrors: Partial<Record<keyof EditorState, string>>;
  updateMetadata: (field: keyof EditorState, value: string) => void;
  editorSettings: EditorSettings;
  onSettingsChange: (settings: EditorSettings) => void;
  userData: UserData;
  hasIllustration?: boolean;
  features: EvaluatedFeature[];
  isProcessing: boolean;
  onTranspose: (steps: -1 | 1) => void;
  onExecuteFeature: (feature: SmartFeature) => void;
}

type SectionId = "song" | "music" | "recording" | "version" | "tools";

// Sections open on a first visit on large screens, where there is room for them.
const OPEN_ON_LARGE_SCREENS: readonly SectionId[] = [
  "song",
  "music",
  "recording",
  "tools",
];

function MetadataSection({
  title,
  summary,
  icon: Icon,
  initiallyOpen,
  onUserToggle,
  error,
  children,
}: {
  title: string;
  summary?: string;
  icon: LucideIcon;
  initiallyOpen: boolean;
  /** Called only for toggles the user makes, so they can be remembered. */
  onUserToggle: (open: boolean) => void;
  error?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen || !!error);
  // Revealing a new validation error opens the section without remembering it.
  // Adjusted during render rather than in an effect, as React recommends.
  const [shownError, setShownError] = useState(error);
  if (error !== shownError) {
    setShownError(error);
    if (error) setOpen(true);
  }

  return (
    <details
      open={open}
      // `toggle` also fires for state-driven changes (incl. the initial open);
      // only a DOM state differing from ours comes from the user.
      onToggle={(e) => {
        const nowOpen = e.currentTarget.open;
        if (nowOpen === open) return;
        setOpen(nowOpen);
        onUserToggle(nowOpen);
      }}
      className="group/section border-b border-border"
    >
      <summary className="group/toggle flex h-12 cursor-pointer list-none items-center gap-2.5 px-3 py-1 text-foreground group-open/section:bg-primary group-open/section:text-primary-foreground focus-visible:outline-2 focus-visible:-outline-offset-4 [&::-webkit-details-marker]:hidden">
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9375rem] font-semibold tracking-tight">
            {title}
          </span>
          {summary && (
            <span className="block truncate text-xs text-muted-foreground group-open/section:text-primary-foreground">
              {summary}
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 motion-safe:transition-transform group-hover/toggle:translate-y-0.5 group-open/section:rotate-180 group-open/section:group-hover/toggle:-translate-y-0.5"
        />
      </summary>
      <div className="@container space-y-2 px-3 py-2.5">{children}</div>
    </details>
  );
}

const MetadataEditor: FC<MetadataEditorProps> = ({
  editingSongId,
  defaultMetadata,
  metadata,
  extractedMetadata,
  fieldErrors,
  updateMetadata,
  editorSettings,
  onSettingsChange,
  userData,
  hasIllustration = false,
  features,
  isProcessing,
  onExecuteFeature,
  onTranspose,
}) => {
  const { t, i18n } = useLingui();
  const { songDB, catalog } = useSongDB(userData);
  const catalogIndex = useMemo(() => indexEditorCatalog(catalog), [catalog]);
  const tags = parseTags(metadata.tags);
  const { matches: matchingSongs, versionTarget } = useMemo(
    () =>
      catalogIndex.findMatches(metadata.artist, metadata.title, editingSongId),
    [catalogIndex, metadata.artist, metadata.title, editingSongId],
  );
  const titleSuggestions = useMemo(
    () =>
      versionTarget
        ? []
        : catalogIndex.suggestTitles(
            metadata.artist,
            metadata.title,
            editingSongId,
          ),
    [
      catalogIndex,
      metadata.artist,
      metadata.title,
      editingSongId,
      versionTarget,
    ],
  );
  const [rememberedOpen, setRememberedOpen] = useLocalStorageState<
    Partial<Record<SectionId, boolean>>
  >("editor/metadata-open-sections", { defaultValue: {} });
  const [isLargeScreen] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1024px)").matches,
  );
  /** `contextualOpen` forces a section open when the song has content there worth seeing. */
  function sectionProps(id: SectionId, contextualOpen = false) {
    return {
      initiallyOpen:
        contextualOpen ||
        (rememberedOpen[id] ??
          (isLargeScreen && OPEN_ON_LARGE_SCREENS.includes(id))),
      onUserToggle: (open: boolean) =>
        setRememberedOpen((prev) => ({ ...prev, [id]: open })),
    };
  }

  function fieldProps(field: keyof EditorState) {
    return {
      value: metadata[field]?.toString(),
      onChange: (value: string) => updateMetadata(field, value),
      modified: defaultMetadata[field] !== metadata[field],
      error: fieldErrors[field],
      disabled: extractedMetadata[field] !== undefined,
    };
  }

  const capo = metadata.capo;
  const musicSummary = [
    metadata.key,
    capo != null && t`Capo ${capo}`,
    metadata.tempo && `${metadata.tempo} BPM`,
    metadata.timeSignature,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="metadata-panel w-full">
      <MetadataSection
        {...sectionProps("song")}
        title={t`Song details`}
        icon={Music2}
        summary={[metadata.title, formatArtists(metadata.artist ?? "")].filter(Boolean).join(" – ")}
        error={fieldErrors.artist || fieldErrors.title || fieldErrors.language || fieldErrors.tags ||
          fieldErrors.featuredIn || fieldErrors.originalSong}
      >
        <MetadataField
          {...fieldProps("title")}
          label={t`Title`}
          placeholder={EXAMPLE_TITLE}
          required
          suggestions={titleSuggestions}
        />
        <ArtistFields
          {...fieldProps("artist")}
          value={metadata.artist ?? ""}
          catalogIndex={catalogIndex}
          placeholder={EXAMPLE_ARTIST}
        />
        <div role="status" className="empty:sr-only">
          {matchingSongs.length > 0 && (
            <div className="rounded-md border border-border bg-muted p-2 text-sm">
              <p>
                {matchingSongs.length === 1 ? (
                  <Trans>This song is already in the catalog.</Trans>
                ) : (
                  <Trans>Matching songs are already in the catalog.</Trans>
                )}
              </p>
              <ul>
                {matchingSongs.map((song) => (
                  <li key={song.id}>
                    <Link
                      to="/song/$songId"
                      params={{ songId: song.id }}
                      className="text-primary underline underline-offset-2"
                    >
                      {formatArtists(song.artist)} — {song.title}
                    </Link>
                    {song.id === versionTarget?.id && (
                      <p>
                        <Trans>
                          Submitting this draft will add a separate version of
                          this song.
                        </Trans>
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <MetadataField
          {...fieldProps("language")}
          label={t`Language`}
          description={t`Choose a language or add one. New languages may appear without a flag.`}
          renderInput={(props) => (
            <SelectOrEditList
              {...props}
              // Languages of the catalog first. The other known ones are offered too,
              // so that nobody adds them again under a translated name.
              options={[...new Set([...Object.keys(songDB.languages), ...KNOWN_LANGUAGES])]}
              getLabel={(language) =>
                (
                  songLanguageName(language) ??
                  (language === "other" ? t`Other` : language)
                ).toLocaleLowerCase(i18n.locale)
              }
              placeholderCollapsed={t`Select language`}
              placeholderSearch={t`Find or add language`}
              noOptionsFoundText={t`No language found.`}
              addNewText={t`Add new language`}
              className="h-10 rounded-lg bg-card px-3 text-foreground shadow-none"
            />
          )}
        />
        <TagsField
          {...fieldProps("tags")}
          modified={normalizeTags(defaultMetadata.tags) !== normalizeTags(metadata.tags)}
        />
        {/* A name stays visible after its tag is turned off, so that it's never saved unseen. */}
        {(metadata.featuredIn || tags.some((tag) => FEATURED_IN_TAGS.includes(tag))) && (
          <MetadataField
            {...fieldProps("featuredIn")}
            modified={(defaultMetadata.featuredIn ?? "") !== (metadata.featuredIn ?? "")}
            label={t`Film or show`}
            description={t`The name of the film, show or game that the song is from. Searching for it finds all its songs.`}
            placeholder={EXAMPLE_FILM}
            suggestions={catalogIndex.suggestFeaturedIn(metadata.featuredIn ?? "")}
          />
        )}
        {(metadata.originalSong || tags.includes("translation")) && (
          <MetadataField
            {...fieldProps("originalSong")}
            modified={(defaultMetadata.originalSong ?? "") !== (metadata.originalSong ?? "")}
            label={t`Original song`}
            description={t`The title of the song in its original language, without the artist. Searching for it finds the original and all its translations.`}
            placeholder={EXAMPLE_ORIGINAL}
            suggestions={catalogIndex.suggestOriginalSongs(metadata.originalSong ?? "")}
          />
        )}
      </MetadataSection>
      <MetadataSection
        title={t`Musical details`}
        icon={SlidersHorizontal}
        summary={musicSummary}
        {...sectionProps("music", !!editingSongId)}
        error={
          fieldErrors.key ||
          fieldErrors.capo ||
          fieldErrors.tempo ||
          fieldErrors.timeSignature ||
          fieldErrors.range ||
          fieldErrors.startMelody
        }
      >
        <MetadataField
          {...fieldProps("key")}
          label={t`Key`}
          description={t`Use a note name for major (F, Bb) or add m or mi for minor (Dm). Guess key reads the chords in the editor.`}
          placeholder={t`e.g. Dm`}
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="metadata-field-action"
              disabled={extractedMetadata.key !== undefined}
              onClick={() => {
                const guessedKey = guessKey(metadata.chordpro);
                if (guessedKey) {
                  updateMetadata("key", guessedKey.toString());
                }
              }}
            >
              <Trans>Guess key</Trans>
            </Button>
          }
        />
        {/* Pairs stay side by side at every panel width. */}
        <div className="grid grid-cols-2 gap-2">
          <MetadataField
            // "e.g." and an uncommon value, so an empty field does not look filled in.
            {...fieldProps("capo")}
            label={t`Capo`}
            description={t`Fret number. Use 0 for no capo.`}
            inputMode="numeric"
            placeholder={t`e.g. 2`}
          />
          <MetadataField
            {...fieldProps("range")}
            label={t`Vocal range`}
            description={t`Lowest and highest sung notes with octave numbers, e.g. c1-g2. Used by the vocal range filter.`}
            placeholder={t`e.g. c1-g2`}
          />
          {/* Meter first: it decides which note the tempo counts. */}
          <MetadataField
            {...fieldProps("timeSignature")}
            // Short label so it fits on one line at half width.
            label={t`Meter`}
            description={t`Time signature: beats per bar and beat unit, e.g. 4/4, 3/4 or 6/8.`}
            placeholder={t`e.g. 3/4`}
          />
          <MetadataField
            {...fieldProps("tempo")}
            label={t`Tempo`}
            description={t`Beats per minute of the note shown in the field, which follows the meter: a quarter in 4/4 or 3/4, a dotted quarter (the felt beat) in 6/8 or 12/8.`}
            inputMode="numeric"
            // No example: it would not fit, and "♩ = … BPM" already reads as empty.
            placeholder=""
            prefix={
              <>
                <NoteGlyph note={metronomeBeatNote(metadata.timeSignature)} />
                <span aria-hidden>=</span>
              </>
            }
            unit="BPM"
          />
          <TapTempo
            className="col-span-2"
            onTempo={(bpm) => updateMetadata("tempo", bpm)}
            disabled={extractedMetadata.tempo !== undefined}
            hasVideo={!!parseYoutubeId(metadata.youtubeId)}
          />
        </div>
        <MetadataField
          {...fieldProps("startMelody")}
          label={t`Start melody`}
          description={t`The opening notes in order, e.g. c# d e. This optional field has no fixed notation.`}
          placeholder={t`e.g. c# d e`}
        />
        <TransposeControl
          content={metadata.chordpro}
          isProcessing={isProcessing}
          onTranspose={onTranspose}
        />
      </MetadataSection>
      <MetadataSection
        {...sectionProps("recording")}
        title={t`Recording`}
        icon={Play}
        summary={metadata.youtubeId || t`No video linked`}
        error={fieldErrors.youtubeId}
      >
        <YoutubeField
          value={metadata.youtubeId}
          onChange={(value) => updateMetadata("youtubeId", value)}
          title={metadata.title}
          artist={metadata.artist ?? ""}
          modified={defaultMetadata.youtubeId !== metadata.youtubeId}
          error={fieldErrors.youtubeId}
        />
      </MetadataSection>
      <MetadataSection
        title={t`Version details`}
        icon={Layers}
        summary={metadata.label || metadata.description || t`Add version name`}
        {...sectionProps(
          "version",
          !!(defaultMetadata.label || defaultMetadata.description),
        )}
        error={fieldErrors.label || fieldErrors.description}
      >
        <VersionDetailsFields
          details={metadata}
          defaults={defaultMetadata}
          errors={fieldErrors}
          onChange={updateMetadata}
        />
      </MetadataSection>
      <MetadataSection
        {...sectionProps("tools")}
        title={t`Editor tools`}
        icon={Wrench}
      >
        <SmartFeatures
          features={features}
          isProcessing={isProcessing}
          onExecuteFeature={onExecuteFeature}
        />
        <EditorSettingsComponent
          settings={editorSettings}
          onSettingsChange={onSettingsChange}
          userData={userData}
          hasIllustration={hasIllustration}
        />
      </MetadataSection>
    </div>
  );
};

export default MetadataEditor;
