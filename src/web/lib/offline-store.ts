import { createStore, promisifyRequest, type UseStore } from "idb-keyval";

/**
 * The app's own IndexedDB store: named records and transactions over them.
 * What the records mean is decided in offline-records.ts.
 */

/** The records, as seen inside one transaction. */
export interface Records {
  names(): Promise<string[]>;
  get<T>(name: string): Promise<T | undefined>;
  set(name: string, value: unknown): void;
  remove(name: string): void;
}

export const storageAvailable = () => typeof indexedDB !== "undefined";

let store: UseStore | undefined;

function attempt<T>(mode: IDBTransactionMode, run: (records: Records) => Promise<T>) {
  store ??= createStore("zpevnik", "records");
  return store(mode, async (objects) => {
    const changed = new Set<string>();
    const finished = promisifyRequest(objects.transaction);
    finished.catch(() => {}); // Handled below, but it can fail before we get there.
    try {
      const result = await run({
        names: async () => (await promisifyRequest(objects.getAllKeys())).map(String),
        get: (name) => promisifyRequest(objects.get(name)),
        set: (name, value) => { objects.put(value, name); changed.add(name); },
        remove: (name) => { objects.delete(name); changed.add(name); },
      });
      await finished;
      return { result, changed: [...changed] };
    } catch (error) {
      try {
        objects.transaction.abort();
      } catch {
        // It's over already.
      }
      throw error;
    }
  });
}

// One channel object per tab: it never receives its own messages.
let channel: BroadcastChannel | undefined;
const tabs = () => typeof BroadcastChannel === "undefined"
  ? undefined : channel ??= new BroadcastChannel("zpevnik-records");

/**
 * Applies the changes `run` makes, all or nothing. Inside `run`, wait only for the
 * records: the browser ends the transaction as soon as it waits for anything else,
 * such as a request to the server. `run` may run twice: Safari sometimes drops the
 * connection, so a failure is retried once on a new one.
 */
export async function transact<T>(mode: IDBTransactionMode, run: (records: Records) => Promise<T>): Promise<T> {
  const { result, changed } = await attempt(mode, run).catch(() => {
    store = undefined;
    return attempt(mode, run);
  });
  if (changed.length) tabs()?.postMessage(changed);
  return result;
}

/** Calls `listener` with the names of the records that another tab changed. */
export function onRecordsChanged(listener: (names: string[]) => void) {
  const current = tabs();
  if (current) current.onmessage = ({ data }: MessageEvent<string[]>) => listener(data);
}

/**
 * Asks the browser not to delete the songs when it runs out of space. Firefox
 * shows a question, so call this only when it makes sense to the person.
 */
export async function keepDataOnDevice() {
  try {
    if (!(await navigator.storage?.persisted?.())) await navigator.storage?.persist?.();
  } catch (error) {
    console.warn("Couldn't ask for persistent storage", error);
  }
}
