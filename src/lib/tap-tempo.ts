/** A pause longer than this starts a new tap run. */
export const TAP_RESET_MS = 2000;
/** Only the latest taps count, so the reading follows a tempo change. */
export const TAP_WINDOW = 12;
/** Taps needed before a tempo is reported (two intervals). */
export const TAP_MIN = 3;

/** The run after a tap at `now` (ms, monotonic clock). */
export function addTap(taps: readonly number[], now: number): number[] {
  const last = taps[taps.length - 1];
  const run = last !== undefined && now - last <= TAP_RESET_MS && now > last ? [...taps, now] : [now];
  return run.slice(-TAP_WINDOW);
}

/** Beats per minute of a tap run, or null until there are enough taps. */
export function tapTempoBpm(taps: readonly number[]): number | null {
  if (taps.length < TAP_MIN) return null;
  const span = taps[taps.length - 1] - taps[0];
  return span > 0 ? (60000 * (taps.length - 1)) / span : null;
}
