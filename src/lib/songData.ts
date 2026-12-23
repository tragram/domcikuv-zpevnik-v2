import { Key, SongRange } from "./musicTypes";
import type { ChordPro, EditorState, int, SongLanguage } from "src/lib/song-types";
import type {
  CurrentIllustrationApi,
  SourceAttributionApi,
  SongDataApi,
} from "src/lib/contracts/api-types";
import type { ExternalSearchResult } from "src/lib/contracts/external-search-schema";
import { songBaseId, to_ascii } from "src/lib/song-ids";
import type { SongSourceId } from "src/lib/contracts/song-sources";

const generateFallbackLogo = (bgColor: string, fgColor: string): string => {
  const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
    <rect fill="${bgColor}" width="1204" height="1263" x="-66" y="-89" />
    <g transform="translate(0,12)">
      <g transform="matrix(3.9881201,0,0,3.9881201,-891.73511,-1091.1055)" fill="${fgColor}">
        <path d="m 285.92551,358.08122 c 0,0 -15.50153,29.85651 16.52314,83.23096 32.04467,53.40778 52.28712,60.221 56.5781,60.26501 4.29099,0.044 24.53952,-6.85593 56.5246,-60.16438 32.02467,-53.37445 16.52314,-83.22891 16.52313,-83.22891 0,0 -9.15513,-35.61997 -73.06258,-35.76089 -63.90744,-0.14093 -73.08634,35.65835 -73.08634,35.65835 z" />
        <path d="m 289.40525,359.64878 c 0,0 -14.76336,28.43477 15.73633,79.26758 30.51873,50.86455 49.79725,57.35333 53.8839,57.39525 4.08666,0.0419 23.37097,-6.52946 53.83295,-57.29941 30.49969,-50.83281 15.73633,-79.26563 15.73632,-79.26563 0,0 -8.71917,-33.92378 -69.58341,-34.05799 -60.86423,-0.13422 -69.60604,33.96033 -69.60604,33.96033 z" />
      </g>
    </g>
  </svg>`;

  // encodeURIComponent is crucial here so that the '#' in hex codes doesn't break the URL
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
};

/**
 * Fallback logo colors (background, foreground) for songs without an
 * illustration: sRGB hex of --brand in main.css, oklch(0.74 0.17 62), and a
 * light tint of it. Keep in sync with --brand, like theme_color in
 * public/site.webmanifest and public/icons/favicon.svg.
 */
const BRAND_LOGO: [string, string] = ["#fcc494", "#f99003"];

/**
 * Colors of each external source:
 * - logo: the source's own brand colors (background, foreground) for the
 *   fallback pick logo.
 * - theme: the --brand used to re-theme the song view. It is the source's
 *   main brand color (in the comment) converted to OKLCH, kept as accurate as
 *   the dark theme allows: dark mode shows --brand as is, so lightness is
 *   raised only as far as needed for 4.5:1 on the dark background (and to
 *   0.85 at most), and chroma is lowered only to stay within sRGB. Light mode
 *   takes just the hue (see --primary in main.css).
 */
export const SOURCE_COLORS: Record<SongSourceId, { logo: [string, string]; theme: string }> = {
  // #578DC5, exact
  "pisnicky-akordy": { logo: ["#7BAADF", "#578DC5"], theme: "oklch(0.63 0.1 251)" },
  // #ff7800, exact
  cifraclub: { logo: ["#ffb940", "#ff7800"], theme: "oklch(0.72 0.19 50)" },
  // #9917DA is oklch(0.53 0.26 309): lightened
  "zpevnik-skorepova": { logo: ["#9917DA", "#3B0A54"], theme: "oklch(0.66 0.24 309)" },
  // #B51614 is oklch(0.49 0.19 28): lightened
  "akordy-kytary": { logo: ["#B51614", "#E0E0E0"], theme: "oklch(0.65 0.19 28)" },
};

export class SongData {
  id: string;
  versionId?: string;
  versionStatus?: SongDataApi["versionStatus"];
  versionRevision?: number;
  versionNumber?: number;
  publishedVersionIds?: string[];
  versionLabel?: string | null;
  versionDescription?: string | null;
  versionAuthorId?: string;
  versionParentId?: string | null;
  versionParentIsImported?: boolean;
  versionCreatedAt?: Date | string;
  versionUpdatedAt?: Date | string;
  isOfficial?: boolean;
  submissionIntent?: SongDataApi["submissionIntent"];
  baseRevision?: number | null;
  archivePreviousOnPublish?: boolean;
  makeOfficialOnPublish?: boolean;
  title: string;
  artist: string;
  key?: Key;
  createdAt: Date;
  updatedAt: Date;
  startMelody?: string;
  language?: SongLanguage;
  tempo?: int;
  /** "beats/unit", e.g. "3/4". See src/lib/time-signature.ts. */
  timeSignature?: string;
  capo?: int;
  range?: SongRange;
  /** Canonical 11-char YouTube video id, or undefined. See src/lib/youtube.ts. */
  youtubeId?: string;
  chordpro: ChordPro;
  sourceAttribution: SourceAttributionApi | null;
  importOriginalContent?: string;
  /** Hidden from the browse list, but still searchable and directly accessible. */
  officialVersionId?: string | null;

  // UI-specific fields
  currentIllustration: CurrentIllustrationApi | undefined;
  isFavorite: boolean;
  /** Attribution for the displayed alternative, independent of official status. */
  versionAuthor?: { id: string; name: string };
  /** Set only for not-yet-imported external search results, to point url()/thumbnailURL() at the source instead of an internal song page. */
  previewUrl?: string;
  previewThumbnailURL?: string;

  /** A named alternative or draft is shown rather than the official default. */
  get isCustom(): boolean {
    return this.isOfficial === false;
  }

  constructor(
    songFromDB: SongDataApi & {
      isFavoriteByCurrentUser?: boolean;
    },
  ) {
    this.id = songFromDB.id;
    this.versionId = songFromDB.versionId;
    this.versionStatus = songFromDB.versionStatus;
    this.versionRevision = songFromDB.versionRevision;
    this.versionNumber = songFromDB.versionNumber;
    this.publishedVersionIds = songFromDB.publishedVersionIds;
    this.versionLabel = songFromDB.versionLabel;
    this.versionDescription = songFromDB.versionDescription;
    this.versionAuthorId = songFromDB.versionAuthorId;
    this.versionParentId = songFromDB.versionParentId;
    this.versionParentIsImported = songFromDB.versionParentIsImported;
    this.versionCreatedAt = songFromDB.versionCreatedAt;
    this.versionUpdatedAt = songFromDB.versionUpdatedAt;
    this.isOfficial = songFromDB.isOfficial;
    this.submissionIntent = songFromDB.submissionIntent;
    this.baseRevision = songFromDB.baseRevision;
    this.archivePreviousOnPublish = songFromDB.archivePreviousOnPublish;
    this.makeOfficialOnPublish = songFromDB.makeOfficialOnPublish;
    this.title = songFromDB.title;
    this.artist = songFromDB.artist;
    this.key = this.parseKey(songFromDB.key);
    this.createdAt = new Date(songFromDB.createdAt);
    this.updatedAt = new Date(songFromDB.updatedAt);
    this.startMelody = songFromDB.startMelody || undefined;
    this.language = songFromDB.language as SongLanguage | undefined;
    this.tempo = songFromDB.tempo || undefined;
    this.timeSignature = songFromDB.timeSignature || undefined;

    // Safely assign 0 if it exists, otherwise undefined (not forcing 0 for empty states)
    this.capo = songFromDB.capo !== null ? songFromDB.capo : undefined;

    this.range = this.parseRange(songFromDB.range);
    this.youtubeId = songFromDB.youtubeId || undefined;
    this.chordpro = songFromDB.chordpro;
    this.sourceAttribution = songFromDB.externalSource;
    this.importOriginalContent = songFromDB.importOriginalContent;
    this.officialVersionId = songFromDB.officialVersionId;

    this.currentIllustration = songFromDB.currentIllustration;
    this.isFavorite = songFromDB.isFavoriteByCurrentUser ?? false;
    this.versionAuthor = songFromDB.versionAuthor;
  }

  static fromEditor(data: EditorState): SongData {
    return new SongData({
      ...data,
      versionId: undefined,
      versionStatus: undefined,
      versionRevision: undefined,
      id: SongData.baseId(data.title, data.artist),
      createdAt: new Date(),
      updatedAt: new Date(),
      currentIllustration: undefined,
      tempo: Number(data.tempo) || undefined,
      isFavoriteByCurrentUser: false,
      key: data.key,
      startMelody: data.startMelody,
      // Safely parse strings to numbers, falling back to null for the DB Api
      capo: data.capo === "" || data.capo == null ? null : Number(data.capo),
      range: data.range,
      externalSource: null,
    } as unknown as SongDataApi); // Assert type to bypass strict interface checks on EditorState overlap
  }

  static fromExternalSearch(external: ExternalSearchResult): SongData {
    const song = new SongData({
      id: external.id,
      title: external.title,
      artist: external.artist,
      createdAt: new Date(),
      updatedAt: new Date(),
      key: undefined,
      startMelody: "",
      language: "other",
      capo: null,
      tempo: null,
      range: undefined,
      chordpro: "",
      currentIllustration: undefined,
      isFavoriteByCurrentUser: false,
      externalSource: {
        sourceId: external.sourceId,
        originalContent: "",
        url: external.url,
      },
    } as unknown as SongDataApi);

    song.previewUrl = external.url;
    song.previewThumbnailURL = external.thumbnailURL;
    return song;
  }

  private parseKey(key?: string): Key | undefined {
    if (!key) return undefined;
    try {
      return Key.parse(key, true);
    } catch (error) {
      console.error("Error parsing key:", key, error);
      return undefined;
    }
  }

  private parseRange(range?: string): SongRange | undefined {
    return range ? new SongRange(range) : undefined;
  }

  get ascii_title(): string {
    return to_ascii(this.title);
  }

  get ascii_artist(): string {
    return to_ascii(this.artist);
  }

  get title_for_search(): string {
    return this.ascii_title.toLowerCase();
  }

  get artist_for_search(): string {
    return this.ascii_artist.toLowerCase();
  }

  static baseId(title: string, artist: string) {
    return songBaseId(title, artist);
  }

  static empty() {
    return new SongData({
      id: "",
      title: "",
      artist: "",
      createdAt: new Date(),
      updatedAt: new Date(),
      key: undefined,
      startMelody: "",
      language: "other",
      capo: null, // Replaced 0 with null to match DB
      tempo: null,
      range: undefined,
      chordpro: "",
      currentIllustration: undefined,
      isFavoriteByCurrentUser: false,
      externalSource: null,
    } as unknown as SongDataApi);
  }

  url(): string | undefined {
    if (this.previewUrl) return this.previewUrl;
    return this.id ? `/song/${this.id}` : undefined;
  }

  private get sourceColors() {
    const sourceId = this.sourceAttribution?.sourceId;
    return sourceId ? SOURCE_COLORS[sourceId] : undefined;
  }

  /** Fallback logo for external sources without a generated illustration yet. */
  private sourceFallbackLogo(): string | undefined {
    const logo = this.sourceColors?.logo;
    return logo ? generateFallbackLogo(...logo) : undefined;
  }

  /**
   * Theme brand color of the source for external songs (search previews and
   * imports); the song view re-themes around it (see useSourceTheme).
   */
  get sourceThemeColor(): string | undefined {
    return this.sourceColors?.theme;
  }

  /** Song view background: the thumbnail, or none when source-themed. */
  backgroundURL(): string | undefined {
    return this.sourceThemeColor ? undefined : this.thumbnailURL();
  }

  // Image URL methods
  thumbnailURL(): string | undefined {
    if (this.previewThumbnailURL) return this.previewThumbnailURL;
    if (!this.currentIllustration) {
      const fallback = this.sourceFallbackLogo();
      if (fallback) return fallback;
    }
    return (
      this.currentIllustration?.thumbnailURL ??
      generateFallbackLogo(BRAND_LOGO[0], BRAND_LOGO[1])
    );
  }

  illustrationURL(): string | undefined {
    if (this.previewThumbnailURL) return this.previewThumbnailURL;
    if (!this.currentIllustration) {
      const fallback = this.sourceFallbackLogo();
      if (fallback) return fallback;
    }
    return (
      this.currentIllustration?.imageURL ??
      generateFallbackLogo(BRAND_LOGO[0], BRAND_LOGO[1])
    );
  }

  // JSON serialization for API responses
  toJSON() {
    return {
      id: this.id,
      versionId: this.versionId,
      versionStatus: this.versionStatus,
      versionRevision: this.versionRevision,
      versionNumber: this.versionNumber,
      publishedVersionIds: this.publishedVersionIds,
      versionLabel: this.versionLabel,
      versionDescription: this.versionDescription,
      versionAuthorId: this.versionAuthorId,
      versionAuthor: this.versionAuthor,
      versionParentId: this.versionParentId,
      versionParentIsImported: this.versionParentIsImported,
      versionCreatedAt: this.versionCreatedAt,
      versionUpdatedAt: this.versionUpdatedAt,
      isOfficial: this.isOfficial,
      officialVersionId: this.officialVersionId,
      submissionIntent: this.submissionIntent,
      baseRevision: this.baseRevision,
      archivePreviousOnPublish: this.archivePreviousOnPublish,
      makeOfficialOnPublish: this.makeOfficialOnPublish,
      title: this.title,
      artist: this.artist,
      key: this.key?.toString(),
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      startMelody: this.startMelody,
      language: this.language,
      tempo: this.tempo,
      timeSignature: this.timeSignature,
      capo: this.capo,
      range: this.range?.toString(),
      youtubeId: this.youtubeId,
      chordpro: this.chordpro,
      currentIllustration: this.currentIllustration,
      isFavorite: this.isFavorite,
      externalSource: this.sourceAttribution,
      importOriginalContent: this.importOriginalContent,
      url: this.url(),
      thumbnailURL: this.thumbnailURL(),
      illustrationURL: this.illustrationURL(),
    };
  }

  toChordpro(): string {
    const directives = [
      "title",
      "artist",
      "key",
      "capo",
      "tempo",
    ] as (keyof SongData)[];
    const preamble = directives
      .filter((d) => this[d] !== undefined && this[d] !== null)
      .map((d) => `{${d}: ${this[d]}}`);
    // Standard ChordPro spells the meter directive "time".
    if (this.timeSignature) preamble.push(`{time: ${this.timeSignature}}`);
    return preamble.join("\n") + "\n" + this.chordpro;
  }

  toCustomChordpro(): string {
    const directives = [
      "title",
      "artist",
      "key",
      "capo",
      "tempo",
      "range",
      "language",
      "startMelody",
    ] as (keyof SongData)[];

    // Map only the directives that actually have values
    const preamble = directives
      .filter(
        (d) => this[d] !== undefined && this[d] !== null && this[d] !== "",
      )
      .map((d) => `{${d}: ${this[d]}}`);
    if (this.timeSignature) preamble.push(`{time: ${this.timeSignature}}`);

    if (this.currentIllustration?.illustrationId) {
      preamble.push(
        `{illustrationId: ${this.currentIllustration.illustrationId}}`,
      );
      preamble.push(`{promptId: ${this.currentIllustration.promptId}}`);
    }

    return preamble.join("\n") + "\n\n" + this.chordpro;
  }
}
