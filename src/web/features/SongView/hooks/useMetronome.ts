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

function scheduleClick(ctx: AudioContext, time: number, accent: boolean) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = accent ? 1600 : 1000;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(accent ? 0.9 : 0.55, time + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + CLICK_S);
  osc.connect(gain).connect(ctx.destination);
  osc.start(time);
  osc.stop(time + CLICK_S + 0.01);
}

/**
 * A click metronome. `beatsPerBar` > 1 accents the first click of each bar;
 * 0 or 1 gives every click the same sound. `beat` is the click being heard
 * (`index` within the bar, running `count`), or null when stopped.
 *
 * Stops on its own when the page is hidden (background timers are throttled,
 * which would make the clicks stumble) and when the component unmounts.
 */
export function useMetronome(bpm: number | undefined, beatsPerBar: number) {
  const supported = !!audioContextClass();
  const playable = supported && !!bpm && bpm >= METRONOME_MIN_BPM && bpm <= METRONOME_MAX_BPM;
  const [playing, setPlaying] = useState(false);
  // Index within the bar of the click being heard, plus a running count so a
  // visual pulse can restart even when the index repeats (no accent).
  const [beat, setBeat] = useState<{ index: number; count: number } | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);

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
    const interval = 60 / bpm;
    const accentEvery = beatsPerBar > 1 ? beatsPerBar : 0;
    let nextTime = ctx.currentTime + 0.05;
    let count = 0;
    const timeouts = new Set<number>();

    const schedule = () => {
      while (nextTime < ctx.currentTime + LOOKAHEAD_S) {
        const index = accentEvery ? count % accentEvery : 0;
        const clickCount = count;
        scheduleClick(ctx, nextTime, accentEvery > 0 && index === 0);
        const delay = Math.max(0, (nextTime - ctx.currentTime) * 1000);
        const id = window.setTimeout(() => {
          timeouts.delete(id);
          setBeat({ index, count: clickCount });
        }, delay);
        timeouts.add(id);
        nextTime += interval;
        count++;
      }
    };
    schedule();
    const timer = window.setInterval(schedule, TICK_MS);
    return () => {
      window.clearInterval(timer);
      timeouts.forEach((id) => window.clearTimeout(id));
      setBeat(null);
    };
  }, [playing, bpm, beatsPerBar]);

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

  return { playable, playing: playing && playable, beat, toggle, stop };
}
