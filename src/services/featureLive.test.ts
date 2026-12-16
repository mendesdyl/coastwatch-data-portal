import { afterEach, describe, expect, it, vi } from "vitest";
import type { LiveRequest } from "./featurePopup";
import { fetchLive, liveLines, parseCoopsLatest, parseUsgsIv, prettyUnits, readingText } from "./featureLive";

// Shapes trimmed from live answers (2026-12-15).
const usgs = {
  value: {
    timeSeries: [
      {
        variable: {
          variableName: "Streamflow, ft&#179;/s",
          unit: { unitCode: "ft3/s" },
          noDataValue: -999999,
        },
        values: [{ value: [{ value: "1230.00", dateTime: "2026-12-15T08:30:00.000-06:00" }] }],
      },
      {
        variable: { variableName: "Gage height, ft", unit: { unitCode: "ft" }, noDataValue: -999999 },
        values: [{ value: [{ value: "0.86", dateTime: "2026-12-15T08:30:00.000-06:00" }] }],
      },
      {
        variable: {
          variableName: "Temperature, water, °C",
          unit: { unitCode: "deg C" },
          noDataValue: -999999,
        },
        values: [{ value: [{ value: "-999999", dateTime: "2026-12-15T08:30:00.000-06:00" }] }],
      },
    ],
  },
};
const coops = {
  metadata: { id: "8575512", name: "Annapolis" },
  data: [{ t: "2026-12-16 01:42", v: "10.9", f: "0,0,0" }],
};
const req = (over: Partial<LiveRequest> = {}): LiveRequest => ({
  url: "https://x.test/",
  parser: "usgs-iv",
  units: "°C",
  maxAgeHours: 72,
  ...over,
});

describe("parsers", () => {
  it("reads USGS series, skips the no-data value, fixes unit superscripts", () => {
    const r = parseUsgsIv(usgs);
    expect(r).toEqual([
      { label: "Streamflow", value: 1230, units: "ft³/s", time: Date.UTC(2026, 11, 15, 14, 30) },
      { label: "Gage height", value: 0.86, units: "ft", time: Date.UTC(2026, 11, 15, 14, 30) },
    ]);
    expect(prettyUnits("m3/s")).toBe("m³/s");
    expect(parseUsgsIv({})).toEqual([]);
  });
  it("reads the CO-OPS latest value as GMT", () => {
    expect(parseCoopsLatest(coops, "°C")).toEqual([
      { label: "", value: 10.9, units: "°C", time: Date.UTC(2026, 11, 16, 1, 42) },
    ]);
    expect(parseCoopsLatest({ error: { message: "No data was found" } }, "°C")).toEqual([]);
    expect(parseCoopsLatest({ data: [{ t: "2026-12-16 01:42", v: "" }] }, "°C")).toEqual([]);
  });
});

describe("text", () => {
  it("writes the reading with its UTC time, adding the series name when there are several", () => {
    const [flow] = parseUsgsIv(usgs);
    expect(readingText(flow!, false)).toBe("Latest: 1,230 ft³/s · Dec 15, 14:30 UTC");
    expect(readingText(flow!, true)).toBe("Latest streamflow: 1,230 ft³/s · Dec 15, 14:30 UTC");
  });
  it("says there is no recent reading when everything is older than the limit", () => {
    const now = Date.UTC(2026, 11, 15, 15, 0);
    expect(liveLines(parseUsgsIv(usgs), req(), now)).toHaveLength(2);
    expect(liveLines(parseUsgsIv(usgs), req(), now + 4 * 86_400_000)).toEqual(["No recent reading"]);
    expect(liveLines([], req(), now)).toEqual(["No recent reading"]);
  });
});

describe("fetchLive", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("returns the lines, or null on a failed request or a bad body", async () => {
    const now = Date.UTC(2026, 11, 16, 2, 0);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => coops }));
    expect(await fetchLive(req({ parser: "coops-latest" }), new AbortController().signal, now)).toEqual([
      "Latest: 10.9 °C · Dec 16, 01:42 UTC",
    ]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    expect(await fetchLive(req(), new AbortController().signal, now)).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await fetchLive(req(), new AbortController().signal, now)).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ weird: 1 }) }));
    expect(await fetchLive(req(), new AbortController().signal, now)).toEqual(["No recent reading"]);
  });
});
