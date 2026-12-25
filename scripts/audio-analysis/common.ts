/**
 * Shared pieces of the audio-analysis workflow (see README.md):
 * file locations, the exported song list, the analyzer's results, and the
 * review CSV with its default "apply" rules.
 *
 * Everything here is pure (no DB access), so it can be unit-tested.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Key, KeyMode, Note } from "../../src/lib/musicTypes";
import { normalizeTimeSignature } from "../../src/lib/time-signature";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const SONGS_PATH = path.resolve(__dirname, "songs.json");
export const RESULTS_PATH = path.resolve(__dirname, "results.jsonl");
export const CSV_PATH = path.resolve(__dirname, "suggestions.csv");
export const REFERENCE_PATH = path.resolve(__dirname, "reference.jsonl");
/** Free-text review notes per songId, shown in the review on /dev. */
export const NOTES_PATH = path.resolve(__dirname, "review-notes.json");

// --- Reference values (lookup-reference.ts -> review on /dev) ----------------

/** One recording listed on songbpm.com (Spotify's audio features). */
export type ReferenceMatch = {
  url: string;
  artist: string;
  title: string;
  key: string | null;
  duration: string | null;
  bpm: number | null;
};

/** One line of reference.jsonl. `matches` are results whose artist and title fit. */
export type ReferenceEntry = {
  songId: string;
  query: string;
  matches?: ReferenceMatch[];
  error?: string;
};

/** Lowercase ASCII words: "Nad stádem koní" -> "nad stadem koni". */
export const foldForSearch = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const htmlText = (s: string) =>
  s.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();

/** Result cards of a songbpm.com search page. */
export function parseSearchPage(html: string): ReferenceMatch[] {
  const results: ReferenceMatch[] = [];
  const card = /<a class="hover:bg-foreground\/5[^"]*" href="(\/@[^"]+)">([\s\S]*?)<\/a>/g;
  for (const [, url, block] of html.matchAll(card)) {
    const [artist = "", title = ""] = [...block.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => htmlText(m[1]));
    const field = (name: string) => {
      const m = block.match(new RegExp(`>${name}</span>\\s*<span[^>]*>([\\s\\S]*?)</span>`));
      return m ? htmlText(m[1]) : null;
    };
    results.push({ url, artist, title, key: field("Key"), duration: field("Duration"), bpm: Number(field("BPM")) || null });
  }
  return results;
}

/** Results whose artist shares a word with ours and whose title contains ours (or vice versa). */
export function matchingResults(results: ReferenceMatch[], artist: string, title: string): ReferenceMatch[] {
  const artistWords = foldForSearch(artist).split(" ").filter((w) => w.length > 2);
  const ourTitle = foldForSearch(title);
  return results.filter((r) => {
    const theirArtist = foldForSearch(r.artist);
    const theirTitle = foldForSearch(r.title).replace(/ (live|remaster).*$/, "");
    const artistOk = !artistWords.length || artistWords.some((w) => theirArtist.includes(w));
    return artistOk && (theirTitle.includes(ourTitle) || ourTitle.includes(theirTitle));
  });
}

function readJsonl<T>(file: string): T[] {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf-8")
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as T);
}

/** Latest reference entry per songId. */
export function loadReferences(): Map<string, ReferenceEntry> {
  return new Map(readJsonl<ReferenceEntry>(REFERENCE_PATH).map((r) => [r.songId, r]));
}

export function loadNotes(): Record<string, string> {
  if (!fs.existsSync(NOTES_PATH)) return {};
  return JSON.parse(fs.readFileSync(NOTES_PATH, "utf-8")) as Record<string, string>;
}

/**
 * How a detected BPM relates to reference BPMs: the usual tracker mistakes are
 * half/double tempo and 3:2 (a compound meter counted in eighths or vice versa).
 */
export function tempoRelation(detected: number, references: number[]): string | null {
  if (!references.length) return null;
  const ratios: [number, string][] = [
    [1, "same"], [2, "double"], [0.5, "half"], [1.5, "3:2"], [2 / 3, "2:3"],
  ];
  for (const [ratio, name] of ratios) {
    if (references.some((r) => Math.abs(detected / (r * ratio) - 1) <= 0.04)) return name;
  }
  return "different";
}

// --- Exported songs (export.ts -> analyze.py, report.ts, apply.ts) -----------

/** One song's current version, as it was when exported. */
export type ExportedSong = {
  songId: string;
  versionId: string;
  title: string;
  artist: string;
  youtubeId: string;
  key: string | null;
  capo: number | null;
  tempo: string | null;
  timeSignature: string | null;
  /** First-chord key guess from the sheet, used to cross-check the audio. */
  chordKey: string | null;
};

export type SongsFile = { exportedAt: string; songs: ExportedSong[] };

export function loadSongs(): SongsFile {
  if (!fs.existsSync(SONGS_PATH)) {
    throw new Error("No songs.json found. Run `pnpm run audio:export` first.");
  }
  return JSON.parse(fs.readFileSync(SONGS_PATH, "utf-8")) as SongsFile;
}

// --- Analyzer results (analyze.py -> report.ts) ------------------------------

/** One line of results.jsonl, written by analyze.py. */
export type AnalysisResult = {
  youtubeId: string;
  error?: string;
  bpm?: number;
  /** Share of beat intervals within 8% of the median interval (0–1). */
  bpmConfidence?: number;
  beatsPerBar?: number;
  /** Share of bars that have `beatsPerBar` beats (0–1). */
  meterConfidence?: number;
  /** Pitch class of the tonic, C = 0. */
  keyPitchClass?: number;
  keyMode?: "major" | "minor";
  /** Correlation of the chroma with the best key profile (-1–1). */
  keyConfidence?: number;
};

/** Latest result per video id; later lines win, so a re-run replaces an error. */
export function loadResults(): Map<string, AnalysisResult> {
  const results = new Map<string, AnalysisResult>();
  if (!fs.existsSync(RESULTS_PATH)) return results;
  for (const line of fs.readFileSync(RESULTS_PATH, "utf-8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const result = JSON.parse(line) as AnalysisResult;
    results.set(result.youtubeId, result);
  }
  return results;
}

// --- Suggestions --------------------------------------------------------------

/** Default-accept thresholds: only empty fields with a confident reading. */
export const TEMPO_MIN_CONFIDENCE = 0.6;
export const METER_MIN_CONFIDENCE = 0.8;

/**
 * Beat trackers count 6/8 and 12/8 in dotted-quarter beats, so 2 and 4 beats
 * per bar can also be compound meters. We can't tell, so we suggest the simple
 * meter; 2/4 is never accepted by default because 6/8 is so common in songs.
 */
export function timeSignatureFromBeats(beatsPerBar: number): string | null {
  return normalizeTimeSignature(`${beatsPerBar}/4`);
}

export function keyFromAnalysis(pitchClass: number, mode: "major" | "minor"): Key {
  return new Key(Note.fromValue(pitchClass), mode === "minor" ? KeyMode.Minor : KeyMode.Major);
}

/** Pitch class of the relative major, so relative keys compare equal. */
function relativeMajorPitchClass(key: Key): number {
  const tonic = key.note.getSemitoneValue();
  return key.mode === KeyMode.Minor ? (tonic + 3) % 12 : tonic;
}

/**
 * How the audio key relates to the chart: the chart sounds `capo` semitones
 * higher than written. Returns a short human-readable note for the CSV.
 */
export function describeKeyMatch(audio: Key, chart: Key | undefined, capo: number): string {
  if (!chart) return "no chart key";
  const sounding = chart.transposed(capo);
  if (sounding.equals(audio)) return "matches";
  if (relativeMajorPitchClass(sounding) === relativeMajorPitchClass(audio)) {
    return "relative major/minor";
  }
  let steps = (audio.note.getSemitoneValue() - sounding.note.getSemitoneValue()) % 12;
  if (steps < 0) steps += 12;
  if (steps > 6) steps -= 12;
  const sameMode = audio.mode === sounding.mode;
  return `recording ${steps > 0 ? "+" : ""}${steps} st${sameMode ? "" : ", other mode"}`;
}

/** Capos people actually use; beyond that a mismatch means another key. */
const MAX_USUAL_CAPO = 7;

/** The capo (0 = none) that makes the chart sound like the recording, or null. */
export function capoToMatch(audio: Key, chart: Key | undefined): number | null {
  if (!chart || chart.mode !== audio.mode) return null;
  const capo = (audio.note.getSemitoneValue() - chart.note.getSemitoneValue() + 12) % 12;
  return capo <= MAX_USUAL_CAPO ? capo : null;
}

export type SuggestionRow = {
  songId: string;
  artist: string;
  title: string;
  youtube: string;
  db_tempo: string;
  tempo: string;
  tempo_conf: string;
  apply_tempo: string;
  db_time: string;
  time: string;
  time_conf: string;
  apply_time: string;
  db_key: string;
  capo: string;
  audio_key: string;
  key_check: string;
  key_conf: string;
  key: string;
  apply_key: string;
  note: string;
};

export const CSV_COLUMNS: (keyof SuggestionRow)[] = [
  "songId", "artist", "title", "youtube",
  "db_tempo", "tempo", "tempo_conf", "apply_tempo",
  "db_time", "time", "time_conf", "apply_time",
  "db_key", "capo", "audio_key", "key_check", "key_conf", "key", "apply_key",
  "note",
];

const fixed = (value: number | undefined, digits = 2) =>
  value === undefined ? "" : value.toFixed(digits);

/**
 * Build the review row for one song. Suggestions are always shown; "apply"
 * defaults to "y" only where the DB field is empty and the reading is
 * confident. Existing keys are never replaced (apply.ts refuses that), since
 * the key labels the chart and a new one would need the chords transposed.
 */
export function buildSuggestion(song: ExportedSong, result: AnalysisResult | undefined): SuggestionRow {
  const row: SuggestionRow = {
    songId: song.songId,
    artist: song.artist,
    title: song.title,
    youtube: `https://youtu.be/${song.youtubeId}`,
    db_tempo: song.tempo ?? "",
    tempo: "",
    tempo_conf: "",
    apply_tempo: "",
    db_time: song.timeSignature ?? "",
    time: "",
    time_conf: "",
    apply_time: "",
    db_key: song.key ?? "",
    capo: song.capo ? String(song.capo) : "",
    audio_key: "",
    key_check: "",
    key_conf: "",
    key: "",
    apply_key: "",
    note: "",
  };
  if (!result) {
    row.note = "not analyzed yet";
    return row;
  }
  if (result.error) {
    row.note = result.error;
    return row;
  }

  if (result.bpm !== undefined) {
    row.tempo = String(Math.round(result.bpm));
    row.tempo_conf = fixed(result.bpmConfidence);
    if (!song.tempo && (result.bpmConfidence ?? 0) >= TEMPO_MIN_CONFIDENCE) {
      row.apply_tempo = "y";
    }
  }

  if (result.beatsPerBar !== undefined) {
    const time = timeSignatureFromBeats(result.beatsPerBar);
    if (time) {
      row.time = time;
      row.time_conf = fixed(result.meterConfidence);
      if (
        !song.timeSignature &&
        time !== "2/4" &&
        (result.meterConfidence ?? 0) >= METER_MIN_CONFIDENCE
      ) {
        row.apply_time = "y";
      }
      if (result.beatsPerBar === 2 || result.beatsPerBar === 4) {
        row.note = "beats may be dotted quarters (6/8, 12/8): check";
      }
    }
  }

  if (result.keyPitchClass !== undefined && result.keyMode) {
    const audio = keyFromAnalysis(result.keyPitchClass, result.keyMode);
    // Keep the shift in 0–11 so Note values never go negative.
    const capo = (((song.capo ?? 0) % 12) + 12) % 12;
    const chartKey = Key.parse(song.key ?? song.chordKey, true);
    row.audio_key = audio.toString();
    row.key_conf = fixed(result.keyConfidence);
    row.key_check = describeKeyMatch(audio, chartKey, capo);
    if (!song.key) {
      // The chart is written `capo` semitones below what sounds.
      row.key = audio.transposed(-capo).toString();
      // Only a reading that agrees with the sheet's own first chord is safe.
      if (row.key_check === "matches") row.apply_key = "y";
    }
  }

  return row;
}

// --- CSV ----------------------------------------------------------------------

function csvCell(value: string): string {
  return /[",;\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** UTF-8 with a BOM, so Excel reads Czech titles correctly. */
export function toCsv(rows: SuggestionRow[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const row of rows) lines.push(CSV_COLUMNS.map((c) => csvCell(row[c])).join(","));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/**
 * Parse the review CSV back. Accepts "," or ";" (Excel in a Czech locale
 * saves with semicolons) and quoted cells with embedded separators/newlines.
 */
export function parseCsv(text: string): Record<string, string>[] {
  const source = text.replace(/^\uFEFF/, "");
  const firstLine = source.slice(0, source.search(/\r?\n|$/));
  const separator = firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";

  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === separator) {
      record.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      record.push(cell);
      records.push(record);
      record = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || record.length > 0) {
    record.push(cell);
    records.push(record);
  }

  const [header, ...body] = records;
  if (!header) return [];
  return body
    .filter((cells) => cells.some((c) => c.trim() !== ""))
    .map((cells) => Object.fromEntries(header.map((name, i) => [name.trim(), (cells[i] ?? "").trim()])));
}

/** "y", "yes", "x", "1", "true" (any case) tick an apply column. */
export function isTicked(value: string | undefined): boolean {
  return /^(y|yes|x|1|true|a|ano)$/i.test((value ?? "").trim());
}
