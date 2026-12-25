/**
 * Time signatures are stored as "beats/unit" text, e.g. "4/4", "3/4", "6/8".
 * The beat unit must be a power of two (1–32); beats per bar must be 1–32.
 */
const TIME_SIGNATURE = /^(\d{1,2})\s*\/\s*(\d{1,2})$/;
const BEAT_UNITS = new Set([1, 2, 4, 8, 16, 32]);

/** 6/8, 9/8, 12/8…: eighths felt in groups of three. */
function isCompound(beats: number, unit: number): boolean {
  return unit === 8 && beats > 3 && beats % 3 === 0;
}

/**
 * Metronome main beats per bar, i.e. which beat gets the accent. Compound meters
 * (6/8, 9/8, 12/8) are counted in dotted-quarter beats, as their tempo
 * usually is; 0 means "no accent" (unknown meter).
 */
export function metronomeBeatsPerBar(timeSignature: string | null | undefined): number {
  const normalized = timeSignature ? normalizeTimeSignature(timeSignature) : null;
  if (!normalized) return 0;
  const [beats, unit] = normalized.split("/").map(Number);
  if (isCompound(beats, unit)) return beats / 3;
  return beats;
}

/**
 * Clicks per main beat; those after the first are weak. Compound meters click
 * every eighth (three per beat) and half-note meters (2/2) every quarter;
 * everything else clicks on the beat only.
 */
export function metronomeClicksPerBeat(timeSignature: string | null | undefined): number {
  const normalized = timeSignature ? normalizeTimeSignature(timeSignature) : null;
  if (!normalized) return 1;
  const [beats, unit] = normalized.split("/").map(Number);
  if (isCompound(beats, unit)) return 3;
  return unit === 2 ? 2 : 1;
}

export interface BeatNote {
  /** Note value as a fraction of a whole note's denominator: 1, 2, 4, 8… */
  value: number;
  dotted: boolean;
}

/**
 * The note one main metronome beat (one BPM beat) stands for: the beat unit,
 * or a dotted quarter in compound meters (see metronomeBeatsPerBar). With no
 * meter it is a quarter, the usual meaning of a bare BPM.
 */
export function metronomeBeatNote(timeSignature: string | null | undefined): BeatNote {
  const normalized = timeSignature ? normalizeTimeSignature(timeSignature) : null;
  if (!normalized) return { value: 4, dotted: false };
  const [beats, unit] = normalized.split("/").map(Number);
  if (isCompound(beats, unit)) return { value: 4, dotted: true };
  return { value: unit, dotted: false };
}

/** Canonical "n/d" form of a time signature, or null if it isn't one. */
export function normalizeTimeSignature(value: string): string | null {
  const match = value.trim().match(TIME_SIGNATURE);
  if (!match) return null;
  const beats = Number(match[1]);
  const unit = Number(match[2]);
  if (beats < 1 || beats > 32 || !BEAT_UNITS.has(unit)) return null;
  return `${beats}/${unit}`;
}
