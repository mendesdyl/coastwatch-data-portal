import { describe, expect, it } from "vitest";
import { smokeLag } from "./smoke-lag.mjs";

describe("smokeLag", () => {
  it("is 0 for layers without latencyDays", () => {
    expect(smokeLag({}, undefined)).toBe(0);
  });
  it("uses the layer's latencyDays", () => {
    expect(smokeLag({ latencyDays: 45 }, undefined)).toBe(45);
  });
  it("lets the env override win, for probing", () => {
    expect(smokeLag({ latencyDays: 45 }, "70")).toBe(70);
    expect(smokeLag({ latencyDays: 45 }, "0")).toBe(0);
  });
  it("ignores junk and negatives", () => {
    expect(smokeLag({ latencyDays: -3 }, undefined)).toBe(0);
    expect(smokeLag({}, "abc")).toBe(0);
  });
});
