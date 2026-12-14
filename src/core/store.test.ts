import { describe, expect, it, vi } from "vitest";
import { createStore } from "./store";

describe("createStore", () => {
  it("notifies with next and previous state", () => {
    const s = createStore({ n: 1 });
    const fn = vi.fn();
    s.subscribe(fn);
    s.update((x) => ({ n: x.n + 1 }));
    expect(fn).toHaveBeenCalledWith({ n: 2 }, { n: 1 });
    expect(s.get()).toEqual({ n: 2 });
  });

  it("skips notification when the state object is unchanged", () => {
    const s = createStore({ n: 1 });
    const fn = vi.fn();
    s.subscribe(fn);
    s.update((x) => x);
    expect(fn).not.toHaveBeenCalled();
  });

  it("unsubscribes", () => {
    const s = createStore({ n: 1 });
    const fn = vi.fn();
    const off = s.subscribe(fn);
    off();
    s.update(() => ({ n: 3 }));
    expect(fn).not.toHaveBeenCalled();
  });
});
