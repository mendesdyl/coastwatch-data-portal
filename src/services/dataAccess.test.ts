import { describe, expect, it } from "vitest";
import fixtures from "./fixtures/data-access-urls.json";
import gridded from "../../public/config/layers/gridded.json";
import type { LayerConfig } from "../core/types";
import {
  GLOBAL_EXTENT,
  defaultLink,
  downloadLinks,
  erddapGraphUrl,
  erddapLink,
  erddapPageUrl,
  erddapSubsetUrl,
  extentLabel,
  fileServerUrl,
  formatCoord,
  hasDownloads,
  hasErddap,
  ncssUrl,
  normalizeExtent,
  type DataRequest,
} from "./dataAccess";

const layers = gridded.layers as unknown as (LayerConfig & { legacyId: string })[];
const byLegacy = new Map(layers.map((l) => [l.legacyId, l]));
const byId = new Map(layers.map((l) => [l.id, l]));
const layer = (id: string) => byId.get(id)!;
const req = (date: string, dateEnd: string | null = null): DataRequest => ({ date, time: null, dateEnd });

// The fixtures' USERextent is [north, west, south, east]; ours is [west, south, east, north].
const [N, W, S, E] = fixtures.userExtentNWSE.map(Number) as [number, number, number, number];
const EXTENT: [number, number, number, number] = [W, S, E, N];

describe("coordinates", () => {
  it("formats up to 4 decimals without trailing zeros", () => {
    expect(formatCoord(-72.25)).toBe("-72.25");
    expect(formatCoord(35)).toBe("35");
    expect(formatCoord(12.345678)).toBe("12.3457");
  });
  it("orders and clamps extents", () => {
    expect(normalizeExtent([200, 95, -200, -95])).toEqual([-180, -90, 180, 90]);
    expect(normalizeExtent([-60, 10, -70, 20])).toEqual([-70, 10, -60, 20]);
    expect(extentLabel([-70, 10, -60, 20])).toBe("W -70, S 10, E -60, N 20");
  });
});

describe("URLs for one product (hand-checked against the original)", () => {
  const l = layer("ghrsst-blended-ospo");
  it("fileServer", () => {
    expect(fileServerUrl(l, req("2026-01-08"))).toEqual({
      method: "fileserver",
      url: "https://coastwatch.noaa.gov/thredds/fileServer/Blended/SST5km/Night/GHRSSTOSPO/2026/20260108000000-OSPO-L4_GHRSST-SSTfnd-Geo_Polar_Blended_Night-GLOB-v02.0-fv01.0.nc",
      filename: "20260108000000-OSPO-L4_GHRSST-SSTfnd-Geo_Polar_Blended_Night-GLOB-v02.0-fv01.0.nc",
    });
  });
  it("NCSS: variables, north/west/east/south, then the fixed service options", () => {
    expect(ncssUrl(l, req("2026-01-08"), EXTENT)?.url).toBe(
      "https://coastwatch.noaa.gov/thredds/ncss/Blended/SST5km/Night/GHRSSTOSPO/2026/20260108000000-OSPO-L4_GHRSST-SSTfnd-Geo_Polar_Blended_Night-GLOB-v02.0-fv01.0.nc?var=analysed_sst,analysis_error,mask,sea_ice_fraction&north=41.5&west=-72.25&east=-64.5&south=35&disableProjSubset=on&horizStride=1&addLatLon=true&accept=netcdf",
    );
  });
  it("ERDDAP subset: single date, then a range", () => {
    expect(erddapSubsetUrl(l, req("2026-01-08"), EXTENT)?.url).toBe(
      "https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDsstDaily.nc?analysed_sst%5B(2026-01-08T00:00:00Z)%3a1%3a(2026-01-08T00%3a00%3a00Z)%5D%5B(35)%3a1%3a(41.5)%5D%5B(-72.25)%3a1%3a(-64.5)%5D",
    );
    expect(erddapSubsetUrl(l, req("2026-01-08", "2026-01-11"), EXTENT)).toMatchObject({
      url: expect.stringContaining("(2026-01-08T00:00:00Z)%3a1%3a(2026-01-11T00%3a00%3a00Z)"),
      filename: "noaacwBLENDEDsstDaily_2026-01-08_2026-01-11_subset.nc",
    });
  });
  it("ERDDAP graph page: one time step, surface plot of the variable", () => {
    expect(erddapGraphUrl(l, req("2026-01-08", "2026-01-11"), EXTENT)).toBe(
      "https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDsstDaily.graph?analysed_sst%5B(2026-01-08T00:00:00Z)%3a1%3a(2026-01-08T00%3a00%3a00Z)%5D%5B(35)%3a1%3a(41.5)%5D%5B(-72.25)%3a1%3a(-64.5)%5D&.draw=surface&.vars=longitude%7Clatitude%7Canalysed_sst",
    );
  });
  it("global uses the original's box just inside the poles", () => {
    expect(GLOBAL_EXTENT).toEqual([-179.975, -89.9749, 179.975, 89.9749]);
    expect(ncssUrl(l, req("2026-01-08"), GLOBAL_EXTENT)?.url).toContain(
      "&north=89.9749&west=-179.975&east=179.975&south=-89.9749&",
    );
  });
  it("a range does not change file downloads (one file per date, as the original)", () => {
    expect(fileServerUrl(l, req("2026-01-08", "2026-01-11"))?.url).toBe(
      fileServerUrl(l, req("2026-01-08"))?.url,
    );
  });
});

describe("availability", () => {
  it("lists the methods a product offers", () => {
    const l = layer("ghrsst-blended-ospo");
    expect(downloadLinks(l, req("2026-01-08"), EXTENT).map((x) => x.method)).toEqual([
      "fileserver",
      "ncss",
      "erddap",
    ]);
    expect(hasDownloads(l)).toBe(true);
    expect(hasErddap(l)).toBe(true);
  });
  it("hides what the config lacks and never links aggregations as files", () => {
    const agg = layers.find((x) => x.source.type === "thredds-wms" && x.source.time.code === "N")!;
    expect(fileServerUrl(agg, req("2026-01-08"))).toBeNull();
    expect(ncssUrl(agg, req("2026-01-08"), EXTENT)).toBeNull();
    expect(downloadLinks(agg, req("2026-01-08"), EXTENT).map((x) => x.method)).toEqual(["erddap"]);
    const none = layers.find((x) => !x.data?.fileServer && !x.data?.erddapSubset && !x.data?.ncss)!;
    expect(hasDownloads(none)).toBe(false);
  });
  it("builds the NCSS root from the WMS base, not from the catalog's ncSubset (sometimes a WCS or aggregation path)", () => {
    const l = layer("ghrsst-blended-star");
    expect(l.data?.ncss).toContain("/thredds/wcs/");
    expect(ncssUrl(l, req("2015-01-08"), EXTENT)?.url).toMatch(
      /^https:\/\/coastwatch\.noaa\.gov\/thredds\/ncss\/Blended\/SST5km\/Night\/GHRSSTSTAR\/2015\//,
    );
  });
  it("adds .nc to ERDDAP templates that have no file type, and keeps the host of the dataset", () => {
    const l = layer("seascapes8");
    const u = erddapSubsetUrl(l, req("2026-01-08"), EXTENT)?.url;
    expect(u).toMatch(
      /^https:\/\/cwcgom\.aoml\.noaa\.gov\/erddap\/griddap\/noaa_aoml_seascapes_8day\.nc\?CLASS/,
    );
  });
  it("falls back to the dataset page for layers with an id but no template", () => {
    const l = layer("nceiblendwind");
    expect(erddapPageUrl(l)).toBeNull();
    expect(erddapPageUrl(l, "https://example.test/erddap/griddap/")).toBe(
      "https://example.test/erddap/griddap/noaacwBlendedWindsDaily.graph",
    );
    expect(erddapLink(l, req("2026-01-08"), EXTENT, "https://example.test/erddap/griddap/")).toBe(
      "https://example.test/erddap/griddap/noaacwBlendedWindsDaily.graph",
    );
  });
  it("picks the cart link like the original: whole file for global, NCSS for a view or box", () => {
    const l = layer("ghrsst-blended-ospo");
    expect(defaultLink(l, req("2026-01-08"), "global", GLOBAL_EXTENT)?.method).toBe("fileserver");
    expect(defaultLink(l, req("2026-01-08"), "view", EXTENT)?.method).toBe("ncss");
    expect(defaultLink(l, req("2026-01-08"), "box", EXTENT)?.method).toBe("ncss");
    const agg = layers.find((x) => x.source.type === "thredds-wms" && x.source.time.code === "N")!;
    expect(defaultLink(agg, req("2026-01-08"), "global", GLOBAL_EXTENT)?.method).toBe("erddap");
  });
});

describe("matches what the original portal built", () => {
  type Orig = {
    id: string;
    date: string;
    end: string;
    file: string | null;
    fileServer: string | { error: string } | null;
    ncss: string | { error: string } | null;
    erddap: string | { error: string } | null;
    erddapRange: string | { error: string } | null;
  };
  const cases = fixtures.cases as Orig[];
  // Codes whose file names the time engine corrects on purpose (src/time/CLAUDE.md).
  const FIXED_BY_ENGINE = new Set(["w", "x", "m", "o", "N", "S"]);
  /** The original ends file names with "?" (it was a WMS query); fileServer ignores it. */
  const noQuery = (u: string) => u.replace(/\?$/, "").replace(/^(https?:\/\/[^/?#]+)\/{2,}/, "$1/");
  /** gen-config collapses `host//path`; the original's URLs keep it. */
  const slash = (u: string) => u.replace(/^(https?:\/\/[^/?#]+)\/{2,}/, "$1/");

  it("builds identical fileServer, NCSS and ERDDAP URLs for every recorded case", () => {
    const stats = { fileServer: 0, ncss: 0, erddap: 0, erddapRange: 0, engineFixes: 0 };
    const bad: string[] = [];
    for (const c of cases) {
      const l = byLegacy.get(c.id);
      if (!l) continue;
      const code = l.source.type === "thredds-wms" ? l.source.time.code : "";
      const r = { ...req(c.date), time: "18:30" }; // the generator ran the original at 18:30
      const ours = {
        fileServer: fileServerUrl(l, r)?.url,
        ncss: ncssUrl(l, r, EXTENT)?.url,
      };
      const theirsFile = typeof c.fileServer === "string" ? noQuery(c.fileServer) : null;
      // Only compare when the original made a plain file URL and the engine agrees on the file name.
      if (ours.fileServer && theirsFile) {
        if (ours.fileServer === theirsFile) stats.fileServer++;
        else if (FIXED_BY_ENGINE.has(code)) stats.engineFixes++;
        else bad.push(`fileServer ${c.id} ${c.date}: ${ours.fileServer} vs ${theirsFile}`);
      }
      if (ours.ncss && typeof c.ncss === "string") {
        if (ours.ncss === slash(c.ncss)) stats.ncss++;
        else if (FIXED_BY_ENGINE.has(code)) stats.engineFixes++;
        else bad.push(`ncss ${c.id} ${c.date}: ${ours.ncss} vs ${c.ncss}`);
      }
      const e1 = erddapSubsetUrl(l, r, EXTENT)?.url;
      const e2 = erddapSubsetUrl(l, { ...req(c.date, c.end), time: "18:30" }, EXTENT)?.url;
      // Templates without a file type: the original opens the ERDDAP form, we ask for .nc.
      const nc = (u: string) => u.replace(/\.nc\?/, "?");
      if (e1 && typeof c.erddap === "string") {
        if (nc(e1) === nc(slash(c.erddap))) stats.erddap++;
        else bad.push(`erddap ${c.id} ${c.date}: ${e1} vs ${c.erddap}`);
      }
      if (e2 && typeof c.erddapRange === "string") {
        if (nc(e2) === nc(slash(c.erddapRange))) stats.erddapRange++;
        else bad.push(`erddap range ${c.id} ${c.date}: ${e2} vs ${c.erddapRange}`);
      }
    }
    expect(bad.slice(0, 3)).toEqual([]);
    // Make sure the comparison really ran on a broad sample.
    expect(stats.fileServer).toBeGreaterThan(300);
    expect(stats.ncss).toBeGreaterThan(300);
    expect(stats.erddap).toBeGreaterThan(100);
    expect(stats.erddapRange).toBeGreaterThan(100);
  });
});
