import { describe, expect, it } from "vitest";
import {
  decodeSlots,
  dayDir,
  encodeSlots,
  groupSlots,
  parseWmsTimeValues,
  slotsFromFiles,
  windowDates,
} from "./slots.mjs";

const layer = {
  source: {
    time: {
      code: "t",
      dir: "YYYY/JJJ/",
      file: "YYYYMMDDHHmm",
      fileBase: "<fbftag>00-X.nc",
      step: "PT10M",
    },
  },
};

describe("slot encoding", () => {
  it("sorts, de-duplicates and drops the colon", () => {
    expect(encodeSlots(["10:20", "00:10", "00:10"])).toBe("0010,1020");
    expect(encodeSlots([])).toBe("");
  });
  it("round-trips", () => {
    expect(decodeSlots(encodeSlots(["23:50", "00:00"]))).toEqual(["00:00", "23:50"]);
    expect(decodeSlots("")).toEqual([]);
  });
});

describe("windowDates", () => {
  it("ends today, oldest first", () => {
    expect(windowDates("2026-12-15", 3)).toEqual(["2026-12-13", "2026-12-14", "2026-12-15"]);
  });
});

describe("slotsFromFiles", () => {
  it("keeps grid times whose file exists", () => {
    const files = new Set(["20261215000000-X.nc", "20261215001000-X.nc", "20261215235000-X.nc", "other.nc"]);
    expect(slotsFromFiles(layer, "2026-12-15", files)).toEqual(["00:00", "00:10", "23:50"]);
  });
  it("is empty for a missing folder", () => {
    expect(slotsFromFiles(layer, "2026-12-15", null)).toEqual([]);
  });
  it("names the day folder", () => {
    expect(dayDir(layer, "2026-12-15")).toBe("2026/349/");
  });
});

describe("groupSlots", () => {
  it("groups by day and ignores days outside the window", () => {
    const g = groupSlots(
      [
        { date: "2026-12-14", time: "23:50" },
        { date: "2026-12-15", time: "00:00" },
        { date: "2026-01-01", time: "00:00" },
      ],
      ["2026-12-14", "2026-12-15", "2026-12-16"],
    );
    expect(g).toEqual({ "2026-12-14": ["23:50"], "2026-12-15": ["00:00"], "2026-12-16": [] });
  });
});

describe("parseWmsTimeValues", () => {
  it("expands lists and ranges", () => {
    const xml = `<Dimension name="time" units="ISO8601">2026-12-14T23:50:00.000Z,2026-12-15T00:00:00Z/2026-12-15T00:20:00Z/PT10M</Dimension>`;
    expect(parseWmsTimeValues(xml)).toEqual([
      { date: "2026-12-14", time: "23:50" },
      { date: "2026-12-15", time: "00:00" },
      { date: "2026-12-15", time: "00:10" },
      { date: "2026-12-15", time: "00:20" },
    ]);
  });
  it("is null without a time dimension", () => {
    expect(parseWmsTimeValues("<x/>")).toBeNull();
  });
});
