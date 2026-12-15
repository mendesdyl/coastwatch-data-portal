import { describe, expect, it } from "vitest";
import { buildChart, niceTicks } from "./lineChart";

const box = { width: 400, height: 200, margin: { top: 10, right: 10, bottom: 30, left: 40 } };

describe("niceTicks", () => {
  it("picks round steps", () => {
    expect(niceTicks(294.4, 295.4, 6)).toEqual([294.4, 294.6, 294.8, 295, 295.2, 295.4]);
    expect(niceTicks(0, 100, 5)).toEqual([0, 50, 100]);
    expect(niceTicks(5, 5)).toEqual([5]);
  });
});

describe("buildChart", () => {
  const s = {
    label: "SST",
    times: ["2026-12-08T12:00:00Z", "2026-12-09T12:00:00Z", "2026-12-10T12:00:00Z", "2026-12-11T12:00:00Z"],
    values: [1, null, 3, 2] as (number | null)[],
  };
  it("draws a line inside the plot area with a gap at the missing value", () => {
    const c = buildChart([s], box);
    expect(c.empty).toBe(false);
    const line = c.lines[0]!;
    expect(line.points).toHaveLength(3);
    expect(line.d.match(/M/g)).toHaveLength(2); // the null breaks the path
    for (const p of line.points) {
      expect(p.x).toBeGreaterThanOrEqual(40);
      expect(p.x).toBeLessThanOrEqual(390);
      expect(p.y).toBeGreaterThanOrEqual(10);
      expect(p.y).toBeLessThanOrEqual(170);
    }
    // time runs left to right, larger values are higher up
    expect(line.points[0]!.x).toBeLessThan(line.points[1]!.x);
    expect(line.points[1]!.y).toBeLessThan(line.points[0]!.y);
  });
  it("labels the x axis with dates", () => {
    const c = buildChart([s], box);
    expect(c.xTicks[0]!.label).toBe("2026-12-08");
    expect(c.xTicks.at(-1)!.label).toBe("2026-12-11");
    expect(c.yTicks.length).toBeGreaterThan(1);
  });
  it("shares one scale between series", () => {
    const c = buildChart([s, { ...s, label: "B", values: [10, 10, 10, 10] }], box);
    expect(c.lines[1]!.points[0]!.y).toBeLessThan(c.lines[0]!.points[2]!.y);
  });
  it("handles a single point, a flat series and nothing", () => {
    expect(
      buildChart([{ label: "x", times: [s.times[0]!], values: [5] }], box).lines[0]!.points,
    ).toHaveLength(1);
    expect(buildChart([{ ...s, values: [2, 2, 2, 2] }], box).empty).toBe(false);
    expect(buildChart([{ ...s, values: [null, null, null, null] }], box).empty).toBe(true);
    expect(buildChart([], box).empty).toBe(true);
  });
});
