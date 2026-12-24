import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyFallbacks,
  applyVersions,
  stripTitleVersions,
  stripVersion,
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
  unitsFor,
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

describe("fallbacks", async () => {
  const data = JSON.parse(await readFile(path.join(root, "scripts", "config-fallbacks.json"), "utf8"));
  const layers = (await generate())["gridded.json"].layers;
  const withFallbacks = layers.filter((l) => l.fallbacks);
  const keys = (chain) => chain.map((e) => (typeof e === "string" ? e : e.use));

  it("uses every product and only products that exist", () => {
    const used = new Set(Object.values(data.layers).flatMap(keys));
    expect([...used].sort()).toEqual(Object.keys(data.products).sort());
  });
  it("names only existing layers", () => {
    expect(withFallbacks.map((l) => l.id).sort()).toEqual(Object.keys(data.layers).sort());
    expect(() => applyFallbacks([], { products: {}, layers: { nope: [] } })).toThrow(/unknown ids/);
  });
  it("converts units where the service and the layer differ", () => {
    expect(unitsFor("°C", "Kelvin")).toEqual({ offset: 273.15 });
    expect(unitsFor("K", "deg C")).toEqual({ offset: -273.15 });
    expect(unitsFor("m", "meters")).toBeUndefined();
    expect(() => unitsFor("cm", "meters")).toThrow();
    for (const layer of withFallbacks) {
      for (const f of layer.fallbacks) {
        const repainted =
          ["gibs-wmts", "erddap-image"].includes(f.source.type) ||
          (f.source.type === "cmems-wmts" && !f.source.vector);
        if (!repainted) continue;
        const ostia = f.source.type === "cmems-wmts" && /analysed_sst$/.test(f.source.layer);
        const fromKelvin = ostia && layer.style.units !== "Kelvin";
        const toKelvin = !ostia && layer.style.units === "Kelvin";
        const offset = toKelvin ? 273.15 : fromKelvin ? -273.15 : undefined;
        expect(f.source.units?.offset, layer.id).toBe(offset);
      }
    }
  });
  it("puts GIBS before other services", () => {
    for (const l of withFallbacks) {
      const gibs = l.fallbacks.map((f) => f.service === "nasa-gibs");
      expect(gibs, l.id).toEqual([...gibs].sort((a, b) => b - a));
    }
  });
  it("credits every Copernicus Marine fallback with its DOI", () => {
    for (const l of withFallbacks) {
      for (const f of l.fallbacks.filter((x) => x.service === "copernicus-marine")) {
        const lead = f.source.vector ? "" : "Generated using ";
        expect(f.attribution, l.id).toMatch(
          new RegExp(
            `^${lead}E\\.U\\. Copernicus Marine Service Information; https://doi\\.org/10\\.\\d+/\\S+$`,
          ),
        );
      }
    }
  });
});

describe("versions", () => {
  it("adds version and data type, not the evidence", () => {
    const layers = [{ id: "a" }];
    applyVersions(layers, { layers: { a: { version: "2.0", evidence: "file" } } });
    expect(layers).toEqual([{ id: "a", version: "2.0" }]);
    expect(() => applyVersions([], { layers: { nope: {} } })).toThrow(/unknown ids/);
  });

  it.each([
    ["SST (v3.1, 1985-present)", "3.1", "SST (1985-present)"],
    ["Hotspot (v3.1,1985-present)", "3.1", "Hotspot (1985-present)"],
    ["AHI L3C (v2.9, Ended 2022)", "2.9", "AHI L3C (Ended 2022)"],
    ["VIIRS (CW, v2.6)", "2.6", "VIIRS (CW)"],
    ["L3U (v2.8)", "2.8", "L3U"],
    ["ABI L3C SST(v3.0)", "3.0", "ABI L3C SST"],
    ["L3U (v2.8)", "2.81", "L3U (v2.8)"],
    ["L3U (v2.8)", undefined, "L3U (v2.8)"],
    ["Chlorophyll (SCI, daily)", "1.30", "Chlorophyll (SCI, daily)"],
  ])("takes the version out of %s (%s)", (title, version, expected) => {
    expect(stripVersion(title, version)).toBe(expected);
  });

  it("keeps the version where titles would collide or an override set them", () => {
    const layers = [
      { id: "a", title: "L3U (v2.8)", version: "2.8" },
      { id: "b", title: "L3U (v2.9)", version: "2.9" },
      { id: "c", title: "Other (v1)", version: "1" },
      { id: "d", title: "Set (v1)", version: "1" },
    ];
    stripTitleVersions(layers, new Set(["d"]));
    expect(layers.map((l) => l.title)).toEqual(["L3U (v2.8)", "L3U (v2.9)", "Other", "Set (v1)"]);
  });
});
