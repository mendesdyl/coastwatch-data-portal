import { describe, expect, it } from "vitest";
import { insetsFor, type Rect } from "./insets";

const map: Rect = { left: 0, top: 0, right: 1000, bottom: 600 };

describe("insetsFor", () => {
  it("is just the margin with nothing on the map", () => {
    expect(insetsFor(map, [])).toEqual([24, 24, 24, 24]);
    expect(insetsFor(map, [], { margin: 40 })).toEqual([40, 40, 40, 40]);
  });
  it("a drawer on the left blocks the left", () => {
    expect(insetsFor(map, [{ left: 8, top: 8, right: 328, bottom: 500 }])).toEqual([24, 24, 24, 352]);
  });
  it("a date bar blocks the bottom, a legend in the corner takes the cheaper side", () => {
    const bar: Rect = { left: 300, top: 540, right: 700, bottom: 590 };
    const legend: Rect = { left: 760, top: 400, right: 990, bottom: 590 };
    expect(insetsFor(map, [bar])).toEqual([24, 24, 84, 24]);
    // legend: 190 tall vs 240 wide, so it blocks the bottom
    expect(insetsFor(map, [bar, legend])).toEqual([24, 24, 224, 24]);
  });
  it("top-right controls block the top or right", () => {
    expect(insetsFor(map, [{ left: 900, top: 8, right: 990, bottom: 40 }])).toEqual([64, 24, 24, 24]);
  });
  it("ignores rects off the map or empty", () => {
    const covers: Rect[] = [
      { left: 1200, top: 0, right: 1300, bottom: 600 },
      { left: 10, top: 10, right: 10, bottom: 500 },
      { left: 0, top: 0, right: 0, bottom: 0 },
    ];
    expect(insetsFor(map, covers)).toEqual([24, 24, 24, 24]);
  });
  it("measures against the map rect, not the viewport origin", () => {
    const m: Rect = { left: 100, top: 50, right: 1100, bottom: 650 };
    expect(insetsFor(m, [{ left: 100, top: 50, right: 400, bottom: 600 }])[3]).toBe(324);
  });
  it("caps padding so a usable area remains", () => {
    // A drawer filling the map (phone): the left cannot take more than 60% of the width.
    const [, , , left] = insetsFor(map, [{ left: 0, top: 0, right: 1000, bottom: 600 }]);
    expect(left + 0).toBeLessThanOrEqual(600);
    const p = insetsFor(map, [
      { left: 0, top: 0, right: 700, bottom: 100 },
      { left: 0, top: 300, right: 400, bottom: 600 },
      { left: 0, top: 0, right: 700, bottom: 700 },
    ]);
    expect(p[0] + p[2]).toBeLessThanOrEqual(360);
    expect(p[1] + p[3]).toBeLessThanOrEqual(600);
  });
});
