import { describe, expect, it } from "vitest";
import type { LayerConfig } from "./types";
import { configOutside, decodeOutside, effectiveOutside, encodeOutside } from "./outsideRange";

const cfg = (outside?: object) => ({ style: { outside } }) as unknown as LayerConfig;

describe("outside the range", () => {
  it("encodes below then above as two letters", () => {
    expect(encodeOutside({ below: "transparent", above: "extend" })).toBe("te");
    expect(encodeOutside({ below: "default", above: "default" })).toBe("dd");
  });
  it("decodes every pair and rejects junk", () => {
    for (const a of ["default", "extend", "transparent"] as const)
      for (const b of ["default", "extend", "transparent"] as const)
        expect(decodeOutside(encodeOutside({ below: a, above: b }))).toEqual({ below: a, above: b });
    for (const bad of ["", "t", "tee", "xx", "TE", "t1"]) expect(decodeOutside(bad)).toBeNull();
  });
  it("config default fills missing sides with the server default", () => {
    expect(configOutside(undefined)).toEqual({ below: "default", above: "default" });
    expect(configOutside(cfg({ above: "extend" }))).toEqual({ below: "default", above: "extend" });
  });
  it("instance wins over config", () => {
    const c = cfg({ above: "extend" });
    expect(effectiveOutside(c, {})).toEqual({ below: "default", above: "extend" });
    expect(effectiveOutside(c, { outside: { below: "transparent", above: "transparent" } })).toEqual({
      below: "transparent",
      above: "transparent",
    });
  });
});
