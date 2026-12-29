import { describe, expect, it, vi } from "vitest";
import { createTempUnitPref, TEMP_UNIT_KEY } from "./tempUnit";

const storage = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("temperature unit preference", () => {
  it("starts unset, ignores nonsense and restores a saved choice", () => {
    expect(createTempUnitPref(storage()).get()).toBeNull();
    expect(createTempUnitPref(storage({ [TEMP_UNIT_KEY]: "R" })).get()).toBeNull();
    expect(createTempUnitPref(storage({ [TEMP_UNIT_KEY]: "F" })).get()).toBe("F");
  });
  it("saves a choice and tells listeners once", () => {
    const s = storage();
    const pref = createTempUnitPref(s);
    const fn = vi.fn();
    const off = pref.subscribe(fn);
    pref.set("C");
    pref.set("C");
    expect(fn).toHaveBeenCalledTimes(1);
    expect(s.getItem(TEMP_UNIT_KEY)).toBe("C");
    off();
    pref.set("K");
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("works with blocked storage", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    const pref = createTempUnitPref(blocked);
    pref.set("F");
    expect(pref.get()).toBe("F");
  });
});
