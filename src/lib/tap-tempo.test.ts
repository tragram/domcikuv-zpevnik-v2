import { describe, expect, it } from "vitest";

import { addTap, TAP_RESET_MS, TAP_WINDOW, tapTempoBpm } from "./tap-tempo";

const tapAt = (times: number[]) => times.reduce<number[]>((run, t) => addTap(run, t), []);

describe("tap tempo", () => {
  it("averages the intervals of a run", () => {
    expect(tapTempoBpm(tapAt([0, 500, 1000, 1500]))).toBe(120);
    expect(tapTempoBpm(tapAt([0, 480, 1010, 1500]))).toBe(120);
  });

  it("needs three taps before reporting", () => {
    expect(tapTempoBpm(tapAt([0]))).toBeNull();
    expect(tapTempoBpm(tapAt([0, 500]))).toBeNull();
  });

  it("starts over after a pause", () => {
    const run = tapAt([0, 500, 1000, 1000 + TAP_RESET_MS + 1]);
    expect(run).toEqual([1000 + TAP_RESET_MS + 1]);
  });

  it("follows the latest taps only", () => {
    const slow = Array.from({ length: 10 }, (_, i) => i * 1000); // 60 BPM
    const fast = Array.from({ length: TAP_WINDOW }, (_, i) => 9000 + (i + 1) * 500); // 120 BPM
    const run = tapAt([...slow, ...fast]);
    expect(run).toHaveLength(TAP_WINDOW);
    expect(tapTempoBpm(run)).toBe(120);
  });
});
