const SWING_DEG = 24;

/**
 * Metronome arm angle at a position in main beats: on one side or the other
 * exactly on every beat. Before the first beat it waits at the side.
 */
export function metronomeArmAngle(position: number): number {
  return -SWING_DEG * Math.cos(Math.PI * Math.max(0, position));
}
