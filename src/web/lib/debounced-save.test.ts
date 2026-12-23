import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDebouncedSave } from "./debounced-save";

describe("createDebouncedSave", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("sends only the latest value once changes settle", () => {
    const save = vi.fn();
    const saver = createDebouncedSave<number>(save, 2000);
    saver.schedule(1);
    vi.advanceTimersByTime(1500);
    saver.schedule(2);
    vi.advanceTimersByTime(1999);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(save.mock.calls).toEqual([[2]]);
  });

  it("flushes a waiting value immediately and exactly once", () => {
    const save = vi.fn();
    const saver = createDebouncedSave<number>(save, 2000);
    saver.schedule(1);
    saver.flush();
    saver.flush();
    vi.advanceTimersByTime(5000);
    expect(save.mock.calls).toEqual([[1]]);
  });

  it("does nothing when flushed with nothing waiting", () => {
    const save = vi.fn();
    createDebouncedSave<number>(save, 2000).flush();
    expect(save).not.toHaveBeenCalled();
  });
});
