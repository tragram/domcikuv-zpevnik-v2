// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withI18n } from "~/lib/test-i18n";
import TempoMeta from "./TempoMeta";

const LATENCY = 0.2;
const START = 0.05;

let clicks: { time: number; frequency: number }[];
let ctx: FakeAudioContext;
let frames: FrameRequestCallback[];
let root: Root;
let container: HTMLDivElement;

class FakeAudioContext {
  currentTime = 0;
  outputLatency = LATENCY;
  destination = {};
  constructor() {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    ctx = this;
  }
  resume = async () => {};
  close = async () => {};
  createGain() {
    return {
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect: (to: unknown) => to,
    };
  }
  createOscillator() {
    const frequency = { value: 0 };
    return {
      frequency,
      connect: (to: unknown) => to,
      start: (time: number) => clicks.push({ time, frequency: frequency.value }),
      stop() {},
    };
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  clicks = [];
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function play(timeSignature: string) {
  await act(async () => root.render(withI18n(<TempoMeta tempo={60} timeSignature={timeSignature} />)));
  await act(async () => container.querySelector("button")!.click());
}

/** Runs the audio clock until just before `until` seconds after the first click. */
function clicksUntil(until: number) {
  while (ctx.currentTime < START + until) {
    ctx.currentTime += 0.025;
    vi.advanceTimersByTime(25);
  }
  return clicks.filter((c) => c.time < START + until - 0.001);
}

const [A, B, w] = [1600, 1000, 800];

it.each([
  ["4/4", 4, [A, B, B, B]],
  ["2/2", 2, [A, w, B, w]],
  ["6/8", 2, [A, w, w, B, w, w]],
  ["12/8", 4, [A, w, w, B, w, w, B, w, w, B, w, w]],
])("%s fills the bar with weak clicks and keeps the tempo", async (ts, beats, expected) => {
  await play(ts);
  const bar = clicksUntil(beats);
  expect(bar.map((c) => c.frequency)).toEqual(expected);
  // 60 BPM: main beats stay one second apart.
  bar.filter((c) => c.frequency !== w).forEach((c, i) => expect(c.time).toBeCloseTo(START + i));
});

it("has the arm at a side when a main beat is heard, not when it is scheduled", async () => {
  await play("6/8");
  const arm = container.querySelector<SVGGElement>("svg g")!;
  const drawAt = (heardBeat: number, now = 1000) => {
    // A hair late, so rounding can't put it before the beat.
    ctx.currentTime = START + heardBeat + LATENCY + 1e-6;
    frames.splice(0).forEach((cb) => cb(now));
    return {
      angle: Number(/rotate\((.*)deg\)/.exec(arm.style.transform)![1]),
      accent: arm.querySelector("circle")!.getAttribute("fill") === "currentColor",
    };
  };
  // Sets off right after the click, before anything is heard.
  expect(drawAt(-0.2, 0).angle).toBeCloseTo(0);
  expect(drawAt(-0.15, 60).angle).toBeCloseTo(-12);
  expect(drawAt(-0.1, 120)).toEqual({ angle: -24, accent: false });
  expect(drawAt(0).angle).toBeCloseTo(-24);
  expect(drawAt(0).accent).toBe(true);
  expect(drawAt(0.5).angle).toBeCloseTo(0, 3);
  expect(drawAt(1).angle).toBeCloseTo(24);
  expect(drawAt(1.5).angle).toBeCloseTo(0, 3);
  expect(drawAt(2).angle).toBeCloseTo(-24);
  expect(drawAt(2).accent).toBe(true);
  expect(drawAt(3).angle).toBeCloseTo(24);
  expect(drawAt(3).accent).toBe(false);
});
