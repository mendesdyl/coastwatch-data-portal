import { describe, expect, it } from "vitest";
import { edgeScroll, indexAfterDrop, slotAt } from "./dragReorder";

describe("drag reorder maths", () => {
  const mids = [10, 30, 50];
  it("finds the insertion slot from the pointer position", () => {
    expect(slotAt(mids, 0)).toBe(0);
    expect(slotAt(mids, 20)).toBe(1);
    expect(slotAt(mids, 40)).toBe(2);
    expect(slotAt(mids, 99)).toBe(3);
  });
  it("converts a slot to the final index of the dragged row", () => {
    expect(indexAfterDrop(0, 0)).toBe(0); // dropped where it was
    expect(indexAfterDrop(0, 1)).toBe(0);
    expect(indexAfterDrop(0, 3)).toBe(2); // to the bottom
    expect(indexAfterDrop(2, 0)).toBe(0); // to the top
    expect(indexAfterDrop(1, 3)).toBe(2);
  });
});

describe("edge scroll", () => {
  it("scrolls toward the edge the pointer is near, faster the closer it is", () => {
    expect(edgeScroll(100, 0, 200)).toBe(0);
    expect(edgeScroll(5, 0, 200)).toBeLessThan(0);
    expect(edgeScroll(195, 0, 200)).toBeGreaterThan(0);
    expect(edgeScroll(-10, 0, 200)).toBeLessThan(edgeScroll(20, 0, 200));
    expect(edgeScroll(400, 0, 200)).toBe(14);
  });
});
