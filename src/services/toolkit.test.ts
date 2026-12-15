import { describe, expect, it } from "vitest";
import type { PointClasses, ToolkitGraph } from "../core/types";
import {
  classFor,
  classRange,
  colorFor,
  fillTemplate,
  graphData,
  linearRegression,
  parsePaths,
  trendText,
  yearToIso,
  type SeriesSnapshot,
} from "./toolkit";

const classes: PointClasses = {
  field: "sdd",
  missing: { label: "No data", color: "grey" },
  breaks: [
    { label: "Totally Unsuitable", min: 0, max: 0.5, color: "c0" },
    { label: "Unsuitable", min: 0.5, max: 1.1, color: "c1" },
    { label: "Marginal", min: 1.1, max: 1.6, color: "c2" },
    { label: "Suitable", min: 1.6, max: 3, color: "c3" },
    { label: "Eminently suitable", min: 3, color: "c4" },
  ],
};

describe("classFor", () => {
  it("uses inclusive upper bounds like the original class breaks", () => {
    expect(classFor(0, classes)?.label).toBe("Totally Unsuitable");
    expect(classFor(0.5, classes)?.label).toBe("Totally Unsuitable");
    expect(classFor(0.51, classes)?.label).toBe("Unsuitable");
    expect(classFor(1.6, classes)?.label).toBe("Marginal");
    expect(classFor(3, classes)?.label).toBe("Suitable");
    expect(classFor(9.9, classes)?.label).toBe("Eminently suitable");
  });
  it("gives no class to a missing value; colorFor falls back to `missing`", () => {
    expect(classFor(null, classes)).toBeNull();
    expect(classFor(Number.NaN, classes)).toBeNull();
    expect(colorFor(null, classes)).toBe("grey");
    expect(colorFor(2, classes)).toBe("c3");
    expect(colorFor(undefined, { ...classes, missing: undefined })).toBeNull();
  });
  it("describes ranges", () => {
    expect(classRange(classes.breaks[0]!, "m")).toBe("up to 0.5 m");
    expect(classRange(classes.breaks[1]!, "m")).toBe("0.5 to 1.1 m");
    expect(classRange(classes.breaks[4]!, "m")).toBe("over 3 m");
  });
});

describe("fillTemplate", () => {
  it("fills known fields and blanks unknown ones", () => {
    expect(fillTemplate("{name}, {state}{x}", { name: "Mobile Bay", state: "AL" })).toBe("Mobile Bay, AL");
  });
});

describe("linearRegression", () => {
  it("recovers an exact line", () => {
    const r = linearRegression([0, 1, 2, 3], [1, 3, 5, 7])!;
    expect(r.slope).toBeCloseTo(2);
    expect(r.intercept).toBeCloseTo(1);
    expect(r.r2).toBeCloseTo(1);
    expect(r.n).toBe(4);
  });
  it("skips null values and refuses too few points or no x spread", () => {
    expect(linearRegression([0, 1, 2, 3], [1, null, 5, 7])?.n).toBe(3);
    expect(linearRegression([0, 1], [1, 2])).toBeNull();
    expect(linearRegression([1, 1, 1], [1, 2, 3])).toBeNull();
  });
  it("reports a weak fit with a low R²", () => {
    const r = linearRegression([0, 1, 2, 3, 4], [1, 5, 2, 6, 1])!;
    expect(r.r2).toBeLessThan(0.1);
  });
  it("words the trend per decade", () => {
    expect(trendText({ slope: 0.021, intercept: 0, r2: 0.434, n: 17 }, "°C")).toBe(
      "+0.21 °C per decade (R² 0.43, 17 points)",
    );
    expect(trendText({ slope: -0.05, intercept: 0, r2: 1, n: 5 })).toMatch(/^-0\.50 per decade/);
  });
  it("maps a decimal year back to a date", () => {
    expect(yearToIso(2007)).toBe("2007-01-01T00:00:00.000Z");
    expect(yearToIso(2007.5).slice(0, 7)).toBe("2007-07");
  });
});

describe("graphData", () => {
  const snap: SeriesSnapshot = {
    generated: "x",
    columns: { annual: ["year", "sst", "sd"], monthly: ["year", "month", "sst", "sd"] },
    series: {
      "al-mob": {
        annual: [
          [2007, 22.7, 0.2],
          [2008, 22.4, 0.3],
        ],
        monthly: [
          [2007, 1, 15.2, 0.6],
          [2007, 2, 14.4, 0.5],
          [2008, 1, null, null],
          [2008, 2, 15, 0.4],
        ],
      },
    },
  };
  const cols = { valueColumn: "sst", errorColumn: "sd" };
  const g = (over: Partial<ToolkitGraph>): ToolkitGraph => ({
    id: "g",
    label: "G",
    rows: "annual",
    title: "t",
    ...over,
  });
  it("shapes annual rows with errors and ISO times", () => {
    const d = graphData(snap, "al-mob", g({}), cols);
    expect(d.times).toEqual(["2007-07-01T12:00:00Z", "2008-07-01T12:00:00Z"]);
    expect(d.values).toEqual([22.7, 22.4]);
    expect(d.errors).toEqual([0.2, 0.3]);
    expect(d.years[0]).toBeCloseTo(2007.5, 1);
  });
  it("keeps monthly rows, or one month's rows for a by-month graph", () => {
    expect(graphData(snap, "al-mob", g({ rows: "monthly" }), cols).values).toHaveLength(4);
    const jan = graphData(snap, "al-mob", g({ rows: "monthly", pickMonth: true }), cols, 1);
    expect(jan.times).toEqual(["2007-01-15T12:00:00Z", "2008-01-15T12:00:00Z"]);
    expect(jan.values).toEqual([15.2, null]);
  });
  it("works without an error column and for an unknown id", () => {
    expect(graphData(snap, "al-mob", g({}), { valueColumn: "sst" }).errors).toEqual([null, null]);
    expect(graphData(snap, "zz", g({}), cols).times).toEqual([]);
    expect(graphData(snap, "al-mob", g({}), { valueColumn: "nope" }).times).toEqual([]);
  });
});

describe("parsePaths", () => {
  it("reads Esri polyline JSON and drops bad rings", () => {
    expect(
      parsePaths({
        paths: [
          [
            [1, 2],
            [3, 4],
          ],
          [[5, 6]],
          "x",
        ],
      }),
    ).toEqual([
      [
        [1, 2],
        [3, 4],
      ],
    ]);
    expect(parsePaths(null)).toEqual([]);
    expect(parsePaths({})).toEqual([]);
  });
});
