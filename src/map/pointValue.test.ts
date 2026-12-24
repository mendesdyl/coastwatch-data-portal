import { describe, expect, it } from "vitest";
import gridded from "../../public/config/layers/gridded.json";
import type { LayerConfig, ThreddsWmsSource } from "../core/types";
import { featureInfoUrl, formatValue, isGridded, parseFeatureInfo } from "./pointValue";

const layers = gridded.layers as unknown as LayerConfig[];
const sst = layers.find((l) => l.id === "ghrsst-blended-ospo") as LayerConfig & { source: ThreddsWmsSource };

describe("GetFeatureInfo request", () => {
  it("queries the dated file with a small EPSG:4326 window around the point (lat,lon order)", () => {
    const url = featureInfoUrl(sst, {}, { date: "2026-12-10", time: null }, -70, 36)!;
    expect(
      url.startsWith(
        "https://coastwatch.noaa.gov/thredds/wms/Blended/SST5km/Night/GHRSSTOSPO/2026/20261210000000-",
      ),
    ).toBe(true);
    const q = new URL(url).searchParams;
    expect(q.get("REQUEST")).toBe("GetFeatureInfo");
    expect(q.get("VERSION")).toBe("1.3.0");
    expect(q.get("LAYERS")).toBe("analysed_sst");
    expect(q.get("QUERY_LAYERS")).toBe("analysed_sst");
    expect(q.get("CRS")).toBe("EPSG:4326");
    expect(q.get("BBOX")).toBe("35.95000,-70.05000,36.05000,-69.95000");
    expect([q.get("WIDTH"), q.get("HEIGHT"), q.get("I"), q.get("J")]).toEqual(["101", "101", "50", "50"]);
    expect(q.get("INFO_FORMAT")).toBe("text/xml");
  });
  it("a study layer's pinned date wins over the app date", () => {
    const url = featureInfoUrl(sst, { date: "2026-01-08" }, { date: "2026-12-10", time: null }, 0, 0)!;
    expect(url).toContain("/2026/20260108000000-");
  });
  it("knows which layers are gridded", () => {
    expect(isGridded(sst)).toBe(true);
    expect(layers.some((l) => !isGridded(l))).toBe(true);
  });
});

describe("GetFeatureInfo answer", () => {
  const wrap = (inner: string) =>
    `<?xml version="1.0"?><FeatureInfoResponse><longitude>-70.0</longitude><FeatureInfo>${inner}</FeatureInfo></FeatureInfoResponse>`;
  it("reads value and time", () => {
    expect(parseFeatureInfo(wrap("<time>2026-12-10T12:00:00.000Z</time>\n<value>294.71</value>"))).toEqual({
      value: 294.71,
      time: "2026-12-10T12:00:00.000Z",
    });
  });
  it("treats NaN and a missing value as no data", () => {
    expect(parseFeatureInfo(wrap("<value>NaN</value>")).value).toBeNull();
    expect(parseFeatureInfo(wrap("")).value).toBeNull();
  });
  it("combines vector components", () => {
    const r = parseFeatureInfo(wrap("<value><x>3</x><y>4</y></value>"));
    expect(r.vector).toEqual({ x: 3, y: 4 });
    expect(r.value).toBe(5);
  });
  it("rejects other documents", () => {
    expect(() => parseFeatureInfo("<html>400</html>")).toThrow();
  });
  it("formats values compactly", () => {
    expect(formatValue(294.7123)).toBe("294.7");
    expect(formatValue(0)).toBe("0");
    expect(formatValue(0.012345)).toBe("0.01235");
    expect(formatValue(123456)).toBe("1.23e+5");
  });
});

describe("GetFeatureInfo on a vector group", () => {
  const barb = gridded.layers.find((l) => l.id === "metop-bwindbas") as unknown as Parameters<
    typeof featureInfoUrl
  >[0];
  it("asks the magnitude layer, which ncWMS can answer", () => {
    const u = new URL(featureInfoUrl(barb, {}, { date: "2026-12-10", time: null }, -30, -20)!);
    expect(u.searchParams.get("LAYERS")).toBe("u_wind:v_wind-mag");
    expect(u.searchParams.get("QUERY_LAYERS")).toBe("u_wind:v_wind-mag");
  });
});
