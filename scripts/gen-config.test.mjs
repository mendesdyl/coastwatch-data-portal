import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyOverrides,
  generate,
  kebab,
  layerId,
  parseWms,
  serialize,
  statusOf,
  stepFor,
} from "./gen-config.mjs";
import { validate } from "./validate-config.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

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
