/**
 * Read-only audio-analysis context for the review page: what the analyzer
 * detected, what songbpm.com lists, and review notes. All of it comes from
 * scripts/audio-analysis/ (see its README); any file may be missing.
 */
import {
  describeKeyMatch,
  keyFromAnalysis,
  loadNotes,
  loadReferences,
  loadResults,
  loadSongs,
  tempoRelation,
  timeSignatureFromBeats,
  type AnalysisResult,
  type ExportedSong,
  type ReferenceEntry,
} from "../audio-analysis/common";
import { Key } from "../../src/lib/musicTypes";

export type AudioInfo = {
  detected?: {
    bpm?: number;
    bpmConfidence?: number;
    timeSignature?: string | null;
    meterConfidence?: number;
    key?: string;
    keyCheck?: string;
    keyConfidence?: number;
  };
  error?: string;
  reference?: {
    matches: { bpm: number | null; key: string | null; title: string; duration: string | null; url: string }[];
    /** detected BPM vs the reference BPMs: same / double / half / 3:2 / 2:3 / different */
    relation: string | null;
  };
  /** Hand-written review note (review-notes.json). */
  note?: string;
  /** Rule-based hint about a likely tempo/meter mistake, when there's no note. */
  hint?: string;
  /** Detection corrected by rules learned from reviewed songs. */
  opinion?: TempoOpinion;
};

const DOTTED = "(the metronome clicks dotted quarters in 6/8 and 12/8)";

/**
 * Flags the usual beat-tracker mistakes: no lock (low confidence), eighth
 * notes counted as beats (6 per bar, very fast), compound meters, and
 * half/double tempo against the reference.
 */
export function tempoHint(
  bpm: number,
  confidence: number,
  beatsPerBar: number | undefined,
  relation: string | null,
  references: number[],
): string | null {
  const b = Math.round(bpm);
  const refs = references.join("/");
  if (confidence < 0.4)
    return `Confidence ${Math.round(confidence * 100)}%: the detector couldn't lock on (loose or rubato recording). Tap or leave empty.`;
  if (beatsPerBar === 6)
    return `Detected ${b} with 6 beats per bar: those are eighth notes. If it's 6/8, the dotted quarter is ~${Math.round(b / 3)} ${DOTTED}; if it's 4/4, tap the quarter.`;
  if (b >= 185 && relation !== "same")
    return `${b} BPM is very fast: often double-time, i.e. really ~${Math.round(b / 2)}. Tap what you'd count while strumming.`;
  if (beatsPerBar === 3 && b >= 150)
    return `Detected ${b} in 3: a fast 3/4 at ${b}, or 6/8 at ~${Math.round(b / 3)} per dotted quarter ${DOTTED}. Listen whether it sways in 2 or in 3.`;
  if (b < 70 && relation !== "same")
    return `${b} BPM is slow: right for a ballad, but if it doesn't feel like one it may be half of ~${b * 2}. Quick tap.`;
  if (relation === "half") return `Detected ${b}, songbpm ${refs} (double). Tap what you'd count while strumming.`;
  if (relation === "double") return `Detected ${b}, songbpm ${refs} (half). Probably ~${Math.round(b / 2)}; tap.`;
  if (relation === "3:2" || relation === "2:3")
    return `Detected ${b}, songbpm ${refs}: a 3:2 ratio usually means a compound meter (6/8). Listen and tap.`;
  if (relation === "different") return `Detected ${b}, songbpm ${refs}: they disagree. Tap.`;
  if (confidence < 0.6) return `Confidence ${Math.round(confidence * 100)}%. Tap to confirm.`;
  return null;
}

export type TempoOpinion = {
  tempo: number;
  timeSignature: string;
  /** strong / good: the rules matched the reviewer ~9 in 10 times; check / weak: listen. */
  level: "strong" | "good" | "check" | "weak";
  reason: string;
};

const near = (a: number, b: number) => Math.abs(a / b - 1) <= 0.05;

/**
 * A third opinion next to the raw detection and songbpm: the detection with
 * the corrections the reviewer kept making. Calibrated on 148 reviewed songs
 * (December 2026): 6 detected beats per bar were eighths of a 6/8; 190+ BPM
 * in 2 or 4 was double time; slow (<80) and fast (150–190) detections went
 * either way, so those are only flagged. songbpm only raises confidence: it
 * was off by 2× too often to correct anything.
 */
export function tempoOpinion(
  bpm: number,
  confidence: number,
  beatsPerBar: number | undefined,
  references: number[],
): TempoOpinion {
  let tempo = bpm;
  let timeSignature = beatsPerBar === 3 ? "3/4" : beatsPerBar === 2 ? "2/4" : "4/4";
  let reason = "as detected";
  let ambiguous = false;
  if (beatsPerBar === 6) {
    tempo = bpm / 3;
    timeSignature = "6/8";
    reason = "6 beats per bar are eighths: 6/8 in dotted quarters";
  } else if (bpm >= 190 && beatsPerBar !== 3) {
    tempo = bpm / 2;
    reason = "190+ is double time";
  } else if (bpm >= 185) {
    ambiguous = true;
    reason = beatsPerBar === 3 ? "fast 3: a waltz in quarters, or 6/8?" : "~188: double time?";
  } else if (bpm < 80) {
    ambiguous = true;
    reason = "slow: a ballad, or half the tempo?";
  } else if (bpm >= 150) {
    ambiguous = true;
    reason = beatsPerBar === 3 ? "fast 3: 3/4, or 6/8?" : "fast: maybe double time";
  }
  const refAgrees = references.some((b) => near(b, tempo));
  let level: TempoOpinion["level"];
  if (confidence < 0.4) {
    level = "weak";
    reason = "no steady beat found; tap it";
  } else if (ambiguous) level = "check";
  else if (refAgrees || confidence >= 0.85) level = "strong";
  else level = "good";
  if (refAgrees) reason += "; songbpm agrees";
  return { tempo: Math.round(tempo), timeSignature, level, reason };
}

export type AudioContext = {
  songs: Map<string, ExportedSong>;
  results: Map<string, AnalysisResult>;
  references: Map<string, ReferenceEntry>;
  notes: Record<string, string>;
};

/** Loads the audio-analysis files fresh (the analyzer appends while the page is open). */
export function loadAudioContext(): AudioContext {
  let songs: ExportedSong[] = [];
  try {
    songs = loadSongs().songs;
  } catch {
    /* no export yet */
  }
  return {
    songs: new Map(songs.map((s) => [s.songId, s])),
    results: loadResults(),
    references: loadReferences(),
    notes: loadNotes(),
  };
}

export function audioInfo(songId: string, youtubeId: string | null, ctx: AudioContext): AudioInfo | null {
  const song = ctx.songs.get(songId);
  // The review's current video first: it may be newer than the export.
  const result = ctx.results.get(youtubeId ?? song?.youtubeId ?? "");
  const reference = ctx.references.get(songId);
  const note = ctx.notes[songId];
  if (!result && !reference && !note) return null;

  const info: AudioInfo = {};
  if (note) info.note = note;
  if (result?.error) info.error = result.error;
  else if (result) {
    const detected: NonNullable<AudioInfo["detected"]> = {
      bpm: result.bpm,
      bpmConfidence: result.bpmConfidence,
      timeSignature: result.beatsPerBar ? timeSignatureFromBeats(result.beatsPerBar) : null,
      meterConfidence: result.meterConfidence,
      keyConfidence: result.keyConfidence,
    };
    if (result.keyPitchClass !== undefined && result.keyMode) {
      const audio = keyFromAnalysis(result.keyPitchClass, result.keyMode);
      const capo = (((song?.capo ?? 0) % 12) + 12) % 12;
      detected.key = audio.toString();
      detected.keyCheck = describeKeyMatch(audio, Key.parse(song?.key ?? song?.chordKey ?? null, true), capo);
    }
    info.detected = detected;
  }
  const bpms = (reference?.matches ?? []).map((m) => m.bpm).filter((b): b is number => !!b);
  const relation = result?.bpm ? tempoRelation(result.bpm, bpms) : null;
  if (reference?.matches) {
    info.reference = {
      matches: reference.matches.map(({ bpm, key, title, duration, url }) => ({ bpm, key, title, duration, url })),
      relation,
    };
  }
  if (result?.bpm) {
    info.opinion = tempoOpinion(result.bpm, result.bpmConfidence ?? 0, result.beatsPerBar, bpms);
  }
  if (!note && result?.bpm) {
    const hint = tempoHint(result.bpm, result.bpmConfidence ?? 0, result.beatsPerBar, relation, bpms);
    if (hint) info.hint = hint;
  }
  return info;
}
