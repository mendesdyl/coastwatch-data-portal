import { describe, expect, it, vi } from "vitest";
import { createActiveSources } from "./activeSources";

describe("active sources", () => {
  it("starts at the layer's own source and tells listeners about real changes only", () => {
    const a = createActiveSources();
    const fn = vi.fn();
    const off = a.subscribe(fn);
    expect(a.get("u1")).toEqual({ index: 0, status: "trying" });
    a.set("u1", { index: 1, status: "ok" });
    a.set("u1", { index: 1, status: "ok" });
    expect(fn.mock.calls).toEqual([["u1"]]);
    a.remove("u1");
    a.remove("u1");
    expect(fn).toHaveBeenCalledTimes(2);
    expect(a.get("u1").index).toBe(0);
    off();
    a.set("u1", { index: 2, status: "failed" });
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
