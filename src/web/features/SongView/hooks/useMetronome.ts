import { useCallback, useEffect, useRef, useState } from "react";

// Clicks are scheduled on the audio clock a little ahead of time, so timer
// jitter on the main thread never makes the beat uneven.
const LOOKAHEAD_S = 0.12;
const TICK_MS = 25;
const CLICK_S = 0.03;

export const METRONOME_MIN_BPM = 20;
export const METRONOME_MAX_BPM = 400;

type AudioContextClass = typeof AudioContext;

function audioContextClass(): AudioContextClass | undefined {
  if (typeof window === "undefined") return undefined;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext
  );
}

type ClickKind = "accent" | "beat" | "weak";

const CLICK_SOUNDS: Record<ClickKind, { frequency: number; volume: number }> = {
  accent: { frequency: 1600, volume: 0.9 },
  beat: { frequency: 1000, volume: 0.55 },
  weak: { frequency: 800, volume: 0.07 },
};

function scheduleClick(ctx: AudioContext, time: number, kind: ClickKind) {
  const { frequency, volume } = CLICK_SOUNDS[kind];
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(volume, time + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + CLICK_S);
  osc.connect(gain).connect(ctx.destination);
  osc.start(time);
  osc.stop(time + CLICK_S + 0.01);
}

/**
 * A click metronome. `beatsPerBar` > 1 accents the first beat of each bar;
 * 0 or 1 gives every beat the same sound. `clicksPerBeat` > 1 fills the beats
 * with weak clicks; `bpm` always counts the main beats.
 *
 * `getBeatPosition` is the number of main beats heard since the start (whole
 * exactly on a beat, negative just before the first), or null when stopped.
 * It reads the audio clock, so animations driven by it can't drift from the
 * sound.
 *
 * Stops on its own when the page is hidden (background timers are throttled,
 * which would make the clicks stumble) and when the component unmounts.
 */
export function useMetronome(
  bpm: number | undefined,
  beatsPerBar: number,
  clicksPerBeat = 1,
) {
  const supported = !!audioContextClass();
  const playable = supported && !!bpm && bpm >= METRONOME_MIN_BPM && bpm <= METRONOME_MAX_BPM;
  const [playing, setPlaying] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  // Audio-clock time of the first click.
  const startTimeRef = useRef<number | null>(null);

  const stop = useCallback(() => setPlaying(false), []);
  const toggle = useCallback(() => {
    if (!playable) return;
    // Create/resume the context inside the click: browsers (iOS especially)
    // only allow audio to start from a user gesture.
    if (!ctxRef.current) {
      const Ctx = audioContextClass()!;
      ctxRef.current = new Ctx();
    }
    void ctxRef.current.resume();
    setPlaying((p) => !p);
  }, [playable]);

  useEffect(() => {
    const ctx = ctxRef.current;
    if (!playing || !ctx || !bpm) return;
    const interval = 60 / bpm / clicksPerBeat;
    const start = ctx.currentTime + 0.05;
    startTimeRef.current = start;
    let count = 0;

    const schedule = () => {
      for (;;) {
        const time = start + count * interval;
        if (time >= ctx.currentTime + LOOKAHEAD_S) break;
        const beat = Math.floor(count / clicksPerBeat);
        const kind =
          count % clicksPerBeat !== 0
            ? "weak"
            : beatsPerBar > 1 && beat % beatsPerBar === 0
              ? "accent"
              : "beat";
        scheduleClick(ctx, time, kind);
        count++;
      }
    };
    schedule();
    const timer = window.setInterval(schedule, TICK_MS);
    return () => {
      window.clearInterval(timer);
      startTimeRef.current = null;
    };
  }, [playing, bpm, beatsPerBar, clicksPerBeat]);

  const getBeatPosition = useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx || startTimeRef.current === null || !bpm) return null;
    // What is audible now left the audio clock `outputLatency` ago (long on
    // Bluetooth). Not every browser reports it.
    const heardTime = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
    return ((heardTime - startTimeRef.current) * bpm) / 60;
  }, [bpm]);

  useEffect(() => {
    if (!playing) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") setPlaying(false);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [playing]);

  // A new song or tempo shouldn't keep clicking the old one.
  useEffect(() => stop, [bpm, stop]);

  useEffect(
    () => () => {
      void ctxRef.current?.close();
      ctxRef.current = null;
    },
    [],
  );

  return { playable, playing: playing && playable, getBeatPosition, toggle, stop };
}
