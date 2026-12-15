import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyOverrides,
  creditFor,
  generate,
  swathCreditFor,
  kebab,
  sampleImage,
  layerId,
  normaliseUrls,
  parseWms,
  serialize,
  statusOf,
  stepFor,
} from "./gen-config.mjs";
import { validate } from "./validate-config.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

describe("normaliseUrls", () => {
  it("collapses a doubled slash after the host, only there", () => {
    const o = { a: "https://coastwatch.noaa.gov//erddap/x//y", n: { b: ["http://h.gov///t"] }, c: 3 };
    expect(normaliseUrls(o)).toEqual({
      a: "https://coastwatch.noaa.gov/erddap/x//y",
      n: { b: ["http://h.gov/t"] },
      c: 3,
    });
  });
});

describe("gen-config helpers", () => {
  it("kebab-cases at lower→Upper boundaries only", () => {
    expect(kebab("ghrsstBlendedOSPO")).toBe("ghrsst-blended-ospo");
    expect(kebab("chlN20VIIRS")).toBe("chl-n20-viirs");
    expect(layerId("ghrsstBlendedOSPOd")).toBe("ghrsst-blended-ospo");
  });
  it("reads status from title words, not substrings", () => {
    expect(statusOf("Blended 5km Night")).toBe("active");
    expect(statusOf("ACSPO H-8 (v2.9, Ended 2022)")).toBe("ended");
    expect(statusOf("TEST S-NPP VIIRS Chlorophyll")).toBe("test");
    expect(statusOf("Chlorophyll (Experimental, daily)")).toBe("test");
  });
  it("derives credits by host and product family", () => {
    const c = (dataset, threddsBase = "https://coastwatch.noaa.gov/thredds/wms/x/") =>
      creditFor({ dataset, threddsBase });
    expect(c("ghrsstBlendedOSPOd")).toBe("NOAA OSPO");
    expect(c("CRWSSTd")).toBe("NOAA Coral Reef Watch");
    expect(c("MURSSTeezd")).toBe("NASA JPL MUR");
    expect(c("chlN20VIIRSp")).toMatch(/VIIRS/);
    expect(c("chls3aOLCIp")).toMatch(/Sentinel-3/);
    expect(c("OHCna14d")).toBe("NOAA AOML");
    expect(c("gfstempd", "https://www.ncei.noaa.gov/thredds/wms/model-gfs-003-files/")).toMatch(/GFS/);
    expect(c("somethingNew", "https://example.org/")).toBe("NOAA CoastWatch");
    expect(swathCreditFor("L2s1anrcsx")).toMatch(/Sentinel-1/);
    expect(swathCreditFor("sunmoon")).toBe("NOAA CoastWatch");
  });
  it("splits a WMS string and keeps STYLES apart", () => {
    const w = parseWms(
      "LAYERS=wind&service=WMS&STYLES=barb/greyscale&NUMCOLORBANDS=215&CRS=CRS:84&LOGSCALE=true",
    );
    expect(w).toEqual({
      layer: "wind",
      styles: "barb/greyscale",
      params: { NUMCOLORBANDS: "215", LOGSCALE: "true" },
    });
  });
  it("deep-merges overrides and reports unknown ids", () => {
    const layers = [{ legacyId: "a", title: "x", source: { time: { code: "d" }, url: "u" } }];
    const unknown = applyOverrides(layers, { a: { title: "y", source: { time: null } }, b: {} });
    expect(layers[0]).toEqual({ legacyId: "a", title: "y", source: { url: "u" } });
    expect(unknown).toEqual(["b"]);
  });
});

describe("generated config", () => {
  it("is in sync with the generator (run `pnpm gen:config` after changing it)", async () => {
    const files = await generate();
    for (const [name, doc] of Object.entries(files)) {
      const onDisk = await readFile(path.join(root, "public", "config", "layers", name), "utf8");
      expect(onDisk, name).toBe(serialize(doc));
    }
  });

  it("covers every portal product and swath exactly once", async () => {
    const files = await generate();
    expect(files["gridded.json"].layers).toHaveLength(165);
    expect(files["swaths.json"].layers).toHaveLength(27);
    const legacy = [...files["gridded.json"].layers, ...files["swaths.json"].layers].map((l) => l.legacyId);
    expect(new Set(legacy).size).toBe(legacy.length);
  });

  it("passes schema and cross-file validation", async () => {
    const { errors } = await validate();
    expect(errors).toEqual([]);
  });
});

describe("sampleImage", () => {
  it("reads src with or without spaces around =, absolute or relative", () => {
    expect(sampleImage('<img alt="a" src="https://x.test/a.png"/>')).toBe("https://x.test/a.png");
    expect(sampleImage('<img alt="a"   src = "/cw_html/b.png"/>')).toBe(
      "https://coastwatch.noaa.gov/cw_html/b.png",
    );
    expect(sampleImage("<p>no image</p>")).toBeUndefined();
  });
});

describe("stepFor", () => {
  it("uses the code's native step when the file name carries the time", () => {
    expect(stepFor("t", "YYYYMMDDHHmm")).toBe("PT10M");
    expect(stepFor("h", "YYYYMMDDHH")).toBe("PT1H");
    expect(stepFor("d", "YYYYMMDD")).toBe("P1D");
  });
  it("treats t/h products whose file has no hour as daily (LEO L3S composites at a fixed 12:00)", () => {
    expect(stepFor("t", "YYYYMMDD")).toBe("P1D");
    expect(stepFor("h", "")).toBe("P1D");
  });
});
