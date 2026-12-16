import { describe, expect, it } from "vitest";
import { normaliseWindow } from "../core/ui";
import { arrowDelta, clampRect, dockRect, initialRect, moveBy, parseStoredRect, resizeBy } from "./floatMath";

const vp = { width: 1000, height: 700 };
const min = { minWidth: 300, minHeight: 200 };
const r = { x: 100, y: 100, width: 400, height: 300 };

describe("clampRect", () => {
  it("leaves a rect that fits alone", () => expect(clampRect(r, vp, min)).toEqual(r));
  it("pulls a rect back inside on every side", () => {
    expect(clampRect({ ...r, x: -50, y: -9 }, vp, min)).toMatchObject({ x: 0, y: 0 });
    expect(clampRect({ ...r, x: 900, y: 900 }, vp, min)).toMatchObject({ x: 600, y: 400 });
  });
  it("shrinks a rect larger than the viewport", () => {
    expect(clampRect({ x: 0, y: 0, width: 2000, height: 2000 }, vp, min)).toEqual({
      x: 0,
      y: 0,
      width: 1000,
      height: 700,
    });
  });
  it("lets a tiny viewport win over the minimum size", () => {
    const c = clampRect(r, { width: 250, height: 150 }, min);
    expect(c).toEqual({ x: 0, y: 0, width: 250, height: 150 });
  });
});

describe("moveBy", () => {
  it("moves and stays inside", () => {
    expect(moveBy(r, 10, -20, vp, min)).toMatchObject({ x: 110, y: 80 });
    expect(moveBy(r, -500, -500, vp, min)).toMatchObject({ x: 0, y: 0 });
    expect(moveBy(r, 5000, 5000, vp, min)).toMatchObject({ x: 600, y: 400 });
  });
});

describe("resizeBy", () => {
  it("respects the minimum size", () => {
    expect(resizeBy(r, -999, -999, vp, min)).toMatchObject({ width: 300, height: 200 });
  });
  it("never grows past the viewport edge", () => {
    expect(resizeBy(r, 9999, 9999, vp, min)).toMatchObject({ x: 100, y: 100, width: 900, height: 600 });
  });
});

describe("initialRect", () => {
  const spec = (c: object) => normaliseWindow({ width: 500, height: 400, ...c });
  it("anchors right, left and centre", () => {
    expect(initialRect(spec({ anchor: "right" }), vp)).toMatchObject({ x: 492, y: 56 });
    expect(initialRect(spec({ anchor: "left" }), vp)).toMatchObject({ x: 8 });
    expect(initialRect(spec({ anchor: "center" }), vp)).toMatchObject({ x: 250 });
  });
  it("uses explicit x and y", () => {
    expect(initialRect(spec({ x: 40, y: 90 }), vp)).toMatchObject({ x: 40, y: 90 });
  });
  it("fits a narrow viewport", () => {
    const c = initialRect(spec({}), { width: 420, height: 500 });
    expect(c.x + c.width).toBeLessThanOrEqual(420);
    expect(c.y + c.height).toBeLessThanOrEqual(500);
  });
});

describe("parseStoredRect / arrowDelta", () => {
  it("accepts only complete numeric rects", () => {
    expect(parseStoredRect(JSON.stringify(r))).toEqual(r);
    expect(parseStoredRect(null)).toBeNull();
    expect(parseStoredRect("nope")).toBeNull();
    expect(parseStoredRect('{"x":1,"y":2,"width":"3","height":4}')).toBeNull();
  });
  it("maps arrows, with Shift bigger", () => {
    expect(arrowDelta("ArrowLeft", false)).toEqual([-10, 0]);
    expect(arrowDelta("ArrowDown", true)).toEqual([0, 50]);
    expect(arrowDelta("a", false)).toBeNull();
  });
});

describe("dockRect", () => {
  const drawer = { x: 64, y: 8, width: 320, height: 420 };
  it("sits beside the drawer, gap to its right, same top, width and height", () => {
    expect(dockRect(drawer, 10, vp, min, false)).toEqual({ x: 394, y: 8, width: 320, height: 420 });
  });
  it("is pulled in, not off screen, when it does not fit to the right", () => {
    const narrow = { width: 600, height: 700 };
    expect(dockRect(drawer, 10, narrow, min, false)).toEqual({ x: 280, y: 8, width: 320, height: 420 });
  });
  it("keeps inside a viewport shorter than the drawer", () => {
    const r = dockRect({ ...drawer, height: 900 }, 10, vp, min, false)!;
    expect(r.y + r.height).toBeLessThanOrEqual(vp.height);
  });
  it("is null with no drawer or an empty one", () => {
    expect(dockRect(null, 10, vp, min, false)).toBeNull();
    expect(dockRect({ ...drawer, width: 0 }, 10, vp, min, false)).toBeNull();
  });
  it("takes exactly the drawer's box on a phone", () => {
    const sheet = { x: 0, y: 56, width: 375, height: 540 };
    expect(dockRect(sheet, 10, { width: 375, height: 700 }, min, true)).toEqual(sheet);
  });
});
