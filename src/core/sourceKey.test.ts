import { describe, expect, it } from "vitest";
import { sourceKey } from "./sourceKey";
import type { LayerSource } from "./types";

const key = (source: unknown) => sourceKey(source as LayerSource);

describe("sourceKey", () => {
  it("names the data set, not the variable or the tile", () => {
    const time = { code: "d", step: "P1D" };
    expect(key({ type: "cmems-wmts", url: "https://w/x", layer: "PROD/set/sla", time })).toBe("PROD/set");
    expect(key({ type: "erddap-image", base: "https://e/erddap/griddap/a", time })).toBe(
      "https://e/erddap/griddap/a",
    );
    expect(key({ type: "erddap-picture", base: "https://e/erddap/griddap/b", time })).toBe(
      "https://e/erddap/griddap/b",
    );
    expect(key({ type: "arcgis-image", url: "https://a/ImageServer/exportImage", time })).toBe(
      "https://a/ImageServer",
    );
  });
  it("names a THREDDS file that holds every date, but not a folder of dated files", () => {
    const wms = { type: "thredds-wms", base: "https://h/thredds/wms/UOHC/", layer: "D20" };
    expect(key({ ...wms, time: { code: "T", fileBase: "UOHC.nc", step: "P1D" } })).toBe(
      "https://h/thredds/wms/UOHC/UOHC.nc",
    );
    expect(key({ ...wms, time: { code: "d", fileBase: "<fbftag>.nc", step: "P1D" } })).toBeNull();
  });
});
