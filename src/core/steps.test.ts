import { describe, expect, it } from "vitest";
import { atLatest, finestStep, isSubDaily, parseStep, stepDate } from "./steps";
import type { AppState, Config, LayerConfig } from "./types";

describe("parseStep", () => {
  it("parses dates and times", () => {
    expect(parseStep("P1D")).toEqual({ months: 0, days: 1, minutes: 0 });
    expect(parseStep("P1W")).toEqual({ months: 0, days: 7, minutes: 0 });
    expect(parseStep("P1M")).toEqual({ months: 1, days: 0, minutes: 0 });
    expect(parseStep("P1Y")).toEqual({ months: 12, days: 0, minutes: 0 });
    expect(parseStep("PT10M")).toEqual({ months: 0, days: 0, minutes: 10 });
    expect(parseStep("PT1H")).toEqual({ months: 0, days: 0, minutes: 60 });
  });
  it("rejects junk", () => {
    expect(parseStep("P")).toBeNull();
    expect(parseStep("PT")).toBeNull();
    expect(parseStep("1D")).toBeNull();
    expect(parseStep("P0D")).toBeNull();
  });
  it("detects sub-daily", () => {
    expect(isSubDaily(parseStep("PT10M")!)).toBe(true);
    expect(isSubDaily(parseStep("P1D")!)).toBe(false);
  });
});

describe("stepDate", () => {
  const max = new Date("2026-12-14T12:00:00Z");
  it("steps days, months and minutes", () => {
    expect(stepDate("2026-12-10", null, parseStep("P1D")!, 1, max)).toEqual({
      date: "2026-12-11",
      time: null,
    });
    expect(stepDate("2026-10-31", null, parseStep("P1M")!, 1, max)).toEqual({
      date: "2026-11-30",
      time: null,
    });
    expect(stepDate("2026-12-14", "00:00", parseStep("PT10M")!, -1, max)).toEqual({
      date: "2026-12-13",
      time: "23:50",
    });
  });
  it("never passes the max date", () => {
    expect(stepDate("2026-12-14", null, parseStep("P1D")!, 1, max).date).toBe("2026-12-14");
    expect(stepDate("2026-12-10", null, parseStep("P8D")!, 1, max).date).toBe("2026-12-14");
  });
});

describe("finestStep", () => {
  const layer = (id: string, step: string): LayerConfig => ({
    id,
    title: id,
    group: "g",
    kind: "imagery",
    status: "active",
    source: {
      type: "xyz-time",
      url: "u",
      projection: "EPSG:3857",
      tileSize: 256,
      minZoom: 0,
      maxZoom: 9,
      time: { code: "d", dir: "", file: "", step },
    },
  });
  const config = {
    layers: new Map([
      ["a", layer("a", "P1D")],
      ["g", layer("g", "PT10M")],
    ]),
  } as unknown as Config;
  const state = (ids: string[], pinned = false) =>
    ({
      layers: ids.map((id, i) => ({
        uid: String(i),
        id,
        opacity: 1,
        visible: true,
        ...(pinned ? { date: "2026-01-01" } : {}),
      })),
    }) as unknown as AppState;
  it("picks the finest step of live layers", () => {
    expect(finestStep(state(["a", "g"]), config)).toEqual({ months: 0, days: 0, minutes: 10 });
  });
  it("ignores date-pinned layers and defaults to a day", () => {
    expect(finestStep(state(["g"], true), config)).toEqual({ months: 0, days: 1, minutes: 0 });
  });
});

describe("stepping stops at now", () => {
  const now = new Date("2026-12-14T09:35:00Z");
  it("does not step a sub-daily time past the current time", () => {
    const step = parseStep("PT10M")!;
    expect(stepDate("2026-12-14", "09:30", step, 1, now)).toEqual({ date: "2026-12-14", time: "09:35" });
    expect(atLatest("2026-12-14", "09:30", step, now)).toBe(false);
    expect(atLatest("2026-12-14", "09:35", step, now)).toBe(true);
  });
  it("is at latest on today for daily steps, and not before", () => {
    const day = parseStep("P1D")!;
    expect(atLatest("2026-12-14", null, day, now)).toBe(true);
    expect(atLatest("2026-12-13", null, day, now)).toBe(false);
  });
});
