import { describe, expect, it } from "vitest";
import { iconDataUrl, iconSvg, outlineFor } from "./userDataIcon";

describe("marker icons", () => {
  it("outlines light fills dark and dark fills light", () => {
    expect(outlineFor("#ffffff")).toBe("#14202b");
    expect(outlineFor("#1a73e8")).toBe("#ffffff");
    expect(outlineFor("nope")).toBe("#ffffff");
  });
  it("builds a sized svg and a data URL", () => {
    const svg = iconSvg("M0 0h24v24H0z", "#d93025", 30);
    expect(svg).toContain('width="30"');
    expect(svg).toContain('fill="#d93025"');
    expect(iconDataUrl("M0 0", "#000000", 12)).toMatch(/^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
  });
});
