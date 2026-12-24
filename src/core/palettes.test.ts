import { describe, expect, it } from "vitest";
import palettesJson from "../../public/config/palettes.json";
import gridded from "../../public/config/layers/gridded.json";
import { legendDiffers, paletteFor } from "./palettes";
import type { LayerConfig, LayerSource, PaletteConfig } from "./types";

const thredds = (base: string) => ({ type: "thredds-wms", base }) as unknown as LayerSource;
const gibs = { type: "gibs-wmts", url: "https://gibs.earthdata.nasa.gov/wmts/" } as unknown as LayerSource;
const alg: PaletteConfig = {
  id: "alg",
  title: "Alg",
  swatch: ["#111111", "#222222"],
  stops: ["#cc00ff", "#ff0000"],
  hostStops: { "a.example": ["#000000", "#ff0000"] },
};

describe("paletteFor", () => {
  it("gives the colours the host draws when it has its own version of the palette", () => {
    expect(paletteFor([alg], "alg", thredds("https://a.example/wms/x/"))?.stops).toEqual([
      "#000000",
      "#ff0000",
    ]);
  });
  it("gives the palette's own colours for any other host, and for a source we repaint", () => {
    expect(paletteFor([alg], "alg", thredds("https://b.example/wms/x/"))).toBe(alg);
    expect(paletteFor([alg], "alg", gibs)).toBe(alg);
    expect(paletteFor([alg], "alg")).toBe(alg);
  });
  it("is undefined for an unknown palette", () => {
    expect(paletteFor([alg], "nope", gibs)).toBeUndefined();
  });
});

describe("legendDiffers", () => {
  const map = thredds("https://a.example/wms/x/"); // draws its own version of "alg"
  it("notices a legend image from a host with other colours", () => {
    expect(legendDiffers([alg], "alg", map, "https://b.example/legend.nc")).toBe(true);
    expect(legendDiffers([alg], "alg", thredds("https://b.example/x/"), "https://a.example/l")).toBe(true);
  });
  it("trusts the same host, a host with the same colours, and no image at all", () => {
    expect(legendDiffers([alg], "alg", map, "https://a.example/legend.nc")).toBe(false);
    expect(legendDiffers([alg], "alg", thredds("https://b.example/x/"), "https://c.example/l")).toBe(false);
    expect(legendDiffers([alg], "alg", map, undefined)).toBe(false);
    expect(legendDiffers([alg], "nope", map, "https://b.example/l")).toBe(false);
  });
});

describe("shipped palettes", () => {
  const palettes = palettesJson.palettes as PaletteConfig[];
  const source = (id: string) =>
    (gridded.layers as unknown as LayerConfig[]).find((l) => l.id === id)!.source;
  it("start 'alg' at black on CoastWatch's server and at magenta on AOML's (sampled 2026-12-24)", () => {
    expect(paletteFor(palettes, "alg", source("smap"))?.stops?.[0]).toBe("#000000");
    expect(paletteFor(palettes, "alg", source("tchp"))?.stops?.[0]).toBe("#cc00ff");
  });
  it("give each host version as many stops as the palette itself", () => {
    for (const p of palettes)
      for (const stops of Object.values(p.hostStops ?? {})) expect(stops, p.id).toHaveLength(p.stops!.length);
  });
});
