import { describe, expect, it } from "vitest";
import { wrapExtent } from "./extentTools";

describe("wrapExtent", () => {
  it("leaves an in-range extent alone", () => {
    expect(wrapExtent([-70, 10, -60, 20])).toEqual([-70, 10, -60, 20]);
  });
  it("brings a panned-around-the-world extent back into ±180", () => {
    expect(wrapExtent([290, 10, 300, 20])).toEqual([-70, 10, -60, 20]);
    expect(wrapExtent([-430, 10, -420, 20])).toEqual([-70, 10, -60, 20]);
  });
  it("clamps latitude", () => {
    expect(wrapExtent([-70, -95, -60, 95])).toEqual([-70, -90, -60, 90]);
  });
});
