// Transient status messages ("Loading layer…", errors). Kept out of AppState: not part of the URL.
import type { StatusMessage } from "../map/registry";

export interface StatusEntry extends StatusMessage {
  id: number;
  at: number;
}

export interface StatusBus {
  push(msg: StatusMessage): number;
  clear(id: number): void;
  /** Remove every message for a layer uid (e.g. when it finishes loading). */
  clearFor(uid: string): void;
  list(): StatusEntry[];
  subscribe(fn: (list: StatusEntry[]) => void): () => void;
}

/** `clean` runs over every message's text, e.g. to keep the user's service keys off the screen. */
export function createStatusBus(maxEntries = 5, clean: (text: string) => string = (t) => t): StatusBus {
  let entries: StatusEntry[] = [];
  let next = 1;
  const fns = new Set<(l: StatusEntry[]) => void>();
  const emit = () => fns.forEach((f) => f(entries));
  return {
    push(msg) {
      const id = next++;
      const keep = msg.uid ? entries.filter((e) => e.uid !== msg.uid) : entries;
      entries = [...keep, { ...msg, text: clean(msg.text), id, at: Date.now() }].slice(-maxEntries);
      emit();
      return id;
    },
    clear(id) {
      const before = entries.length;
      entries = entries.filter((e) => e.id !== id);
      if (entries.length !== before) emit();
    },
    clearFor(uid) {
      const before = entries.length;
      entries = entries.filter((e) => e.uid !== uid);
      if (entries.length !== before) emit();
    },
    list: () => entries,
    subscribe(fn) {
      fns.add(fn);
      return () => fns.delete(fn);
    },
  };
}
