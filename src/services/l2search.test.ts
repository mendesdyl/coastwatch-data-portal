// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import l2config from "../../public/config/l2search.json";
import originalUrls from "./fixtures/l2search-urls.json";
import fragmentHtml from "./fixtures/l2-fragment.html?raw";
import emptyHtml from "./fixtures/l2-empty.html?raw";
import type { L2SearchConfig } from "../core/types";
import {
  buildFootprintUrl,
  buildSearchUrl,
  closeRing,
  describeShape,
  httpsUrl,
  netcdfList,
  normalizeRange,
  pageCount,
  pageSlice,
  parseFootprintKml,
  parseResultsHtml,
  pickProduct,
  ringFromExtent,
  wgetList,
  wrapLon,
  type L2Shape,
} from "./l2search";

const cfg = l2config as unknown as L2SearchConfig;
const original = originalUrls as unknown as {
  cases: {
    spacecraft: string;
    product: string;
    lon?: number;
    lat?: number;
    ring?: [number, number][];
    from: string;
    to: string;
    url: string;
  }[];
};

describe("buildSearchUrl", () => {
  it("matches the original portal's request for every spacecraft and product, and for polygons", () => {
    expect(original.cases.length).toBeGreaterThan(25);
    for (const c of original.cases) {
      const sc = cfg.spacecraft.find((s) => s.id === c.spacecraft)!;
      const shape: L2Shape = c.ring
        ? { type: "polygon", ring: c.ring }
        : { type: "point", lon: c.lon!, lat: c.lat! };
      const url = buildSearchUrl(cfg.cgi.search, {
        shape,
        product: pickProduct(sc, c.product),
        from: c.from,
        to: c.to,
      });
      expect(url, c.product).toBe(c.url);
    }
  });
  it("builds a hand-checked point URL", () => {
    const p = pickProduct(cfg.spacecraft.find((s) => s.id === "s2a")!);
    expect(
      buildSearchUrl(cfg.cgi.search, {
        shape: { type: "point", lon: -76.3, lat: 37 },
        product: p,
        from: "2024-06-01",
        to: "2024-06-30",
      }),
    ).toBe(
      "https://coastwatch.noaa.gov/cgi-bin/cwn_L2.cgi?shape=POINT(-76.300 37.000)&offset=0&region=MGRS&sensor=MSI&satellite=Sentinel-2A&product=truecolor&from_date=2024-06-01&to_date=2024-06-30",
    );
  });
  it("closes an open polygon ring and passes the offset", () => {
    const ring: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
    ];
    const url = buildSearchUrl("https://x/c", {
      shape: { type: "polygon", ring },
      product: cfg.spacecraft[0]!.products[0]!,
      from: "2026-01-01",
      to: "2026-01-02",
      offset: 24,
    });
    expect(url).toContain("shape=POLYGON((0.000+0.000,1.000+0.000,1.000+1.000,0.000+0.000))&offset=24&");
  });
  it("builds the footprint URL", () => {
    expect(buildFootprintUrl(cfg.cgi.footprint, "21267597")).toBe(
      "https://coastwatch.noaa.gov/cgi-bin/cwn_L2_kml.cgi?dataid=21267597",
    );
  });
});

describe("config", () => {
  it("has 17 spacecraft, each with at least one product, and unique ids", () => {
    expect(cfg.spacecraft).toHaveLength(17);
    const ids = cfg.spacecraft.flatMap((s) => s.products.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(pickProduct(cfg.spacecraft[0]!, "nope")).toBe(cfg.spacecraft[0]!.products[0]);
  });
});

describe("shapes", () => {
  it("wraps longitude and closes rings", () => {
    expect(wrapLon(190)).toBe(-170);
    expect(wrapLon(-181)).toBe(179);
    expect(
      closeRing([
        [0, 0],
        [1, 1],
        [2, 0],
      ]).at(-1),
    ).toEqual([0, 0]);
    expect(ringFromExtent([-10, 5, 10, 15])).toHaveLength(5);
  });
  it("describes shapes", () => {
    expect(describeShape(null)).toMatch(/No search area/);
    expect(describeShape({ type: "point", lon: -70.5, lat: 40.2 })).toBe("Point at 40.200° N, 70.500° W");
    expect(describeShape({ type: "polygon", ring: ringFromExtent([-80, 25, -75, 30]) })).toMatch(
      /Polygon, 4 corners/,
    );
  });
});

describe("normalizeRange", () => {
  const latest = "2026-12-14";
  it("keeps a valid range", () => {
    expect(normalizeRange({ from: "2026-12-01", to: "2026-12-10" }, latest)).toEqual({
      from: "2026-12-01",
      to: "2026-12-10",
    });
  });
  it("never goes past the latest selectable date", () => {
    expect(normalizeRange({ from: "2026-12-20", to: "2027-01-01" }, latest)).toEqual({
      from: latest,
      to: latest,
    });
  });
  it("drags To along when From moves past it, and stops To at From", () => {
    expect(normalizeRange({ from: "2026-12-12", to: "2026-12-10" }, latest, "from")).toEqual({
      from: "2026-12-12",
      to: "2026-12-12",
    });
    expect(normalizeRange({ from: "2026-12-12", to: "2026-12-01" }, latest, "to")).toEqual({
      from: "2026-12-12",
      to: "2026-12-12",
    });
  });
  it("falls back for unparseable input", () => {
    expect(normalizeRange({ from: "", to: "garbage" }, latest, null, "2026-12-09")).toEqual({
      from: "2026-12-09",
      to: "2026-12-09",
    });
  });
});

describe("parseResultsHtml", () => {
  const parsed = parseResultsHtml(fragmentHtml);
  it("extracts typed results from each granule block", () => {
    expect(parsed.empty).toBe(false);
    expect(parsed.results).toHaveLength(2);
    expect(parsed.results[0]).toEqual({
      dataId: "1001",
      when: "2026-12-01 (335) 16:39:57",
      date: "2026-12-01",
      time: "16:39:57",
      satellite: "NOAA-20",
      thumbnail: "https://www.star.nesdis.noaa.gov//data/x/TV1.png",
      png: "https://www.star.nesdis.noaa.gov//data/x/V1.png",
      netcdf: "https://coastwatch.noaa.gov/data//x/V1.nc",
      other: [],
    });
  });
  it("drops non-https URLs, falls back to the hidden NetCDF text and keeps extra links", () => {
    const r = parsed.results[1]!;
    expect(r.thumbnail).toBeNull();
    expect(r.netcdf).toBe("https://coastwatch.noaa.gov/data//x/V2.nc");
    expect(r.png).toBe("https://www.star.nesdis.noaa.gov/data/x/V2.jpg");
    expect(r.other).toEqual([{ label: "TIFF", url: "https://www.star.nesdis.noaa.gov/data/x/V2.tif" }]);
  });
  it("reports an answer with no granules as empty", () => {
    expect(parseResultsHtml(emptyHtml)).toEqual({ results: [], empty: true });
  });
  it("keeps only https URLs", () => {
    expect(httpsUrl("http://a/b")).toBeNull();
    expect(httpsUrl("javascript:alert(1)")).toBeNull();
    expect(httpsUrl("//a/b")).toBeNull();
    expect(httpsUrl(" https://a/b ")).toBe("https://a/b");
  });
});

describe("lists and paging", () => {
  const { results } = parseResultsHtml(fragmentHtml);
  it("lists NetCDF URLs and a wget script", () => {
    expect(netcdfList(results)).toBe(
      "https://coastwatch.noaa.gov/data//x/V1.nc\nhttps://coastwatch.noaa.gov/data//x/V2.nc\n",
    );
    expect(wgetList(results)).toBe(
      "#!/bin/sh\nwget -c 'https://coastwatch.noaa.gov/data//x/V1.nc'\nwget -c 'https://coastwatch.noaa.gov/data//x/V2.nc'\n",
    );
    expect(netcdfList([])).toBe("");
  });
  it("pages", () => {
    const items = Array.from({ length: 25 }, (_, i) => i);
    expect(pageCount(25, 12)).toBe(3);
    expect(pageCount(0, 12)).toBe(1);
    expect(pageSlice(items, 2, 12)).toEqual([24]);
  });
});

describe("parseFootprintKml", () => {
  it("reads polygon rings", () => {
    const kml = `<kml><Document><Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>-73.06,39.869 -70.257,35.204 -36.23,40.322 -73.06,39.869</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>`;
    expect(parseFootprintKml(kml)).toEqual([
      [
        [-73.06, 39.869],
        [-70.257, 35.204],
        [-36.23, 40.322],
        [-73.06, 39.869],
      ],
    ]);
    expect(parseFootprintKml("<kml/>")).toEqual([]);
  });
});
