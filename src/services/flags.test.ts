import { describe, expect, it } from "vitest";
import { addId, hasFlag, readIds, setFlag, type FlagStorage, readPrefer, savePrefer } from "./flags";

function mem(): FlagStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe("flags", () => {
  it("remembers ids and flags", () => {
    const s = mem();
    expect(hasFlag(s, "t")).toBe(false);
    setFlag(s, "t");
    expect(hasFlag(s, "t")).toBe(true);
    addId(s, "n", "a");
    addId(s, "n", "b");
    expect([...readIds(s, "n")]).toEqual(["a", "b"]);
  });
  it("survives corrupt data and missing or throwing storage", () => {
    const s = mem();
    s.data.set("n", "{oops");
    expect(readIds(s, "n").size).toBe(0);
    s.data.set("n", '{"a":1}');
    expect(readIds(s, "n").size).toBe(0);
    expect(readIds(null, "n").size).toBe(0);
    expect(hasFlag(null, "t")).toBe(false);
    const bad: FlagStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(hasFlag(bad, "t")).toBe(false);
    expect(() => setFlag(bad, "t")).not.toThrow();
    expect([...addId(bad, "n", "x")]).toEqual(["x"]);
  });
});

describe("remembered source preference", () => {
  it("saves and reads it, and tolerates blocked storage", () => {
    const data = new Map<string, string>();
    const storage: FlagStorage = {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
    };
    expect(readPrefer(storage)).toBeNull();
    savePrefer(storage, "fastest");
    expect(data.get("cw.prefer.v1")).toBe("fastest");
    expect(readPrefer(storage)).toBe("fastest");
    savePrefer(storage, null);
    expect(readPrefer(storage)).toBeNull();
    expect(readPrefer(null)).toBeNull();
    const bad = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readPrefer(bad)).toBeNull();
    expect(() => savePrefer(bad, "fastest")).not.toThrow();
  });
});
