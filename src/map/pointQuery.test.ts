// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import OlMap from "ol/Map";
import Draw from "ol/interaction/Draw";
import DragBox from "ol/interaction/DragBox";
import DragZoom from "ol/interaction/DragZoom";
import { drawingActive } from "./pointQuery";

describe("drawingActive", () => {
  it("is false with no drawing tool, and ignores the built-in shift-drag zoom", () => {
    const map = new OlMap({});
    expect(drawingActive(map)).toBe(false);
    map.addInteraction(new DragZoom());
    expect(drawingActive(map)).toBe(false);
  });
  it("is true while a Draw or DragBox interaction is active, false once it is inactive or removed", () => {
    const map = new OlMap({});
    const draw = new Draw({ type: "Point" });
    map.addInteraction(draw);
    expect(drawingActive(map)).toBe(true);
    draw.setActive(false);
    expect(drawingActive(map)).toBe(false);
    draw.setActive(true);
    map.removeInteraction(draw);
    expect(drawingActive(map)).toBe(false);
    map.addInteraction(new DragBox());
    expect(drawingActive(map)).toBe(true);
  });
});
