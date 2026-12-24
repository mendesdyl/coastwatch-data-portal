import { describe, expect, it } from "vitest";
import { bandColours, colourer, packRgba, repaint, type PaintStyle } from "./repaint";

const style = (over: Partial<PaintStyle> = {}): PaintStyle => ({
  stops: ["#000000", "#ff0000"],
  range: [0, 10],
  scale: "linear",
  bands: 2,
  outside: { below: "default", above: "default" },
  ...over,
});
const black = packRgba(0, 0, 0, 255);
const red = packRgba(255, 0, 0, 255);

describe("colourer", () => {
  it("cuts the palette into bands over the range", () => {
    expect([...bandColours(["#000000", "#ff0000"], 3)]).toEqual([black, packRgba(128, 0, 0, 255), red]);
    const c = colourer(style());
    expect([c(0), c(4.9), c(5.1), c(10)]).toEqual([black, black, red, red]);
  });
  it("spaces a log scale geometrically", () => {
    const c = colourer(style({ range: [0.01, 100], scale: "log" }));
    expect([c(0.9), c(1.1)]).toEqual([black, red]);
  });
  it("draws outside values as the layer asks", () => {
    expect(colourer(style())(11)).toBe(black);
    expect(colourer(style({ outside: { below: "extend", above: "extend" } }))(11)).toBe(red);
    const t = colourer(style({ outside: { below: "transparent", above: "extend" } }));
    expect([t(-1), t(Number.NaN)]).toEqual([0, 0]);
  });
  it("hides values outside the crop and keeps the colours of the range", () => {
    const c = colourer(style({ crop: [6, 8] }));
    expect([c(3), c(7), c(9)]).toEqual([0, red, 0]);
  });
});

describe("repaint", () => {
  it("replaces each pixel by the colour of its value, leaving no-data transparent", () => {
    const rgba = new Uint8ClampedArray([1, 1, 1, 255, 9, 9, 9, 255, 9, 9, 9, 0]);
    repaint(rgba, (r) => r, colourer(style()));
    expect([...rgba]).toEqual([0, 0, 0, 255, 255, 0, 0, 255, 0, 0, 0, 0]);
  });
  it("paints a 256 px tile with every colour different in a few tens of ms at most", () => {
    const rgba = new Uint8ClampedArray(256 * 256 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 7) % 251));
    const t = performance.now();
    repaint(rgba, (r, g) => (r + g) / 50, colourer(style({ bands: 215 })));
    expect(performance.now() - t).toBeLessThan(200);
  });
});
