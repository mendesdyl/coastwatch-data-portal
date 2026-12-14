// Minimal typed store: one immutable state object, replaced on every update.
// Subscribers get (next, prev) and compare the slices they care about.

export type Listener<S> = (next: S, prev: S) => void;

export interface Store<S> {
  get(): S;
  /** Replace the state with the result of fn. No-op (no notification) when fn returns the same object. */
  update(fn: (s: S) => S): void;
  subscribe(listener: Listener<S>): () => void;
}

export function createStore<S>(initial: S): Store<S> {
  let state = initial;
  const listeners = new Set<Listener<S>>();
  return {
    get: () => state,
    update(fn) {
      const prev = state;
      const next = fn(prev);
      if (next === prev) return;
      state = next;
      for (const l of [...listeners]) l(next, prev);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
