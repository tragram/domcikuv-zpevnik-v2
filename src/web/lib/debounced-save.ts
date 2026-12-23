/**
 * Debounces saves without dropping them: only the latest value is sent once
 * `delayMs` passes quietly, and `flush` sends a waiting value right away (call it
 * when the page or component is about to go away).
 */
export function createDebouncedSave<T>(
  save: (value: T) => void,
  delayMs: number,
) {
  let pending: { value: T } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    clearTimeout(timer);
    if (!pending) return;
    const { value } = pending;
    pending = undefined;
    save(value);
  };

  const schedule = (value: T) => {
    pending = { value };
    clearTimeout(timer);
    timer = setTimeout(flush, delayMs);
  };

  return { schedule, flush };
}
