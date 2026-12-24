import { describe, expect, it } from "vitest";
import type { CmemsWmtsSource, ErddapImageSource, ErddapPictureSource, GibsWmtsSource } from "../core/types";
import * as r from "./serviceRequests";

const slot = { date: "2026-12-20", time: null };
const time = { code: "d", step: "P1D" };
const gibs: GibsWmtsSource = {
  type: "gibs-wmts",
  url: "https://g.example/{YYYY}-{MM}-{DD}/L7/{z}/{y}/{x}.png",
  layer: "L",
  maxZoom: 7,
  colormap: "https://g.example/c.xml",
  time,
};
const cmems: CmemsWmtsSource = {
  type: "cmems-wmts",
  url: "https://c.example/wmts",
  layer: "p/d/sla",
  maxZoom: 8,
  time,
};
const erddap: ErddapImageSource = {
  type: "erddap-image",
  base: "https://e.example/erddap/griddap/dhw_5km",
  variable: "CRW_SST",
  time,
};
// The rows of dhw_5km's /info page that matter.
const info = {
  table: {
    rows: [
      [
        "dimension",
        "latitude",
        "",
        "float",
        "nValues=3600, evenlySpaced=true, averageSpacing=-0.049999999999999996",
      ],
      ["attribute", "latitude", "actual_range", "float", "-89.975, 89.975"],
      [
        "dimension",
        "longitude",
        "",
        "float",
        "nValues=7200, evenlySpaced=true, averageSpacing=0.049999999999999996",
      ],
      ["attribute", "longitude", "actual_range", "float", "-179.975, 179.975"],
    ],
  },
};

describe("requests", () => {
  it("fills GIBS time and tile tokens", () => {
    expect(r.gibsTileUrl(gibs, slot, { z: 3, x: 2, y: 3 })).toBe("https://g.example/2026-12-20/L7/3/3/2.png");
  });
  it("builds Copernicus tile and feature info URLs", () => {
    const style = r.cmemsStyle(cmems, { min: -0.5, max: 0.5, log: false });
    expect(style).toBe("cmap:turbo,range:-0.5/0.5");
    const url = r.cmemsUrl(cmems, slot, { z: 3, x: 2, y: 3 }, style, { i: 1, j: 2 });
    expect(url).toContain("REQUEST=GetFeatureInfo&LAYER=p/d/sla&STYLE=cmap:turbo,range:-0.5/0.5");
    expect(url).toContain("TILEMATRIX=3&TILEROW=3&TILECOL=2&TIME=2026-12-20T00:00:00.000Z");
    expect(url).toContain("&I=1&J=2");
    expect(r.cmemsStyle({ ...cmems, vector: true }, { min: 0, max: 2, log: false })).toContain(
      "vectorStyle:vector",
    );
  });
  it("asks for the grid points around a tile, north first where the dataset runs so", () => {
    const grid = r.parseErddapInfo(info);
    expect(grid.lat).toMatchObject({ descending: true, min: -89.975 });
    const win = r.erddapWindow(grid, { z: 3, x: 2, y: 3 })!;
    expect(win.lon).toEqual([-90.025, -44.975]);
    expect(win.lat[0]).toBeLessThan(0.001);
    const url = decodeURIComponent(
      r.erddapImageUrl(erddap, grid, slot, win, { min: 0, max: 32, log: false }),
    );
    expect(url).toContain(
      `CRW_SST[(2026-12-20T12:00:00Z)][(${win.lat[1]}):(${win.lat[0]})][(-90.025):(-44.975)]`,
    );
    expect(url).toContain(".colorBar=BlackWhite|C|Linear|0|32|&.size=256|256");
    expect(r.erddapValueUrl(erddap, slot, -70, 30)).toContain(".json?CRW_SST%5B(2026-12-20T12:00:00Z)%5D");
  });
  it("finds the tile and pixel under a point", () => {
    const at = r.tileAt(-72.3, 31.4, 3);
    expect(at).toMatchObject({ z: 3, x: 2, y: 3 });
    expect(r.tileLon(at.x + at.i / 256, 3)).toBeCloseTo(-72.3, 0);
    expect(r.tileLat(at.y + at.j / 256, 3)).toBeCloseTo(31.4, 0);
  });
});

describe("grey ramp", () => {
  it("puts the colour range on steps 1 to 254, in service units", () => {
    const ramp = r.rampRange([283.15, 303.15], "linear", { offset: 273.15 });
    expect(r.rampValue(1, ramp)).toBeCloseTo(10, 6);
    expect(r.rampValue(254, ramp)).toBeCloseTo(30, 6);
    expect(r.rampValue(0, ramp)).toBeLessThan(10);
    expect(r.rampValue(255, ramp)).toBeGreaterThan(30);
  });
  it("does the same on a log scale", () => {
    const ramp = r.rampRange([0.01, 64], "log", undefined);
    expect(ramp.log).toBe(true);
    expect(r.rampValue(1, ramp)).toBeCloseTo(0.01, 6);
    expect(r.rampValue(254, ramp)).toBeCloseTo(64, 4);
  });

  it("asks ERDDAP, which rounds down, so that each value comes back as its nearest step", () => {
    const cases = [
      { range: [0, 20], scale: "linear", values: [0, 0.01, 3.14, 10, 19.99, 20] },
      { range: [0.01, 64], scale: "log", values: [0.01, 0.3, 5, 64] },
    ] as const;
    for (const { range, scale, values } of cases) {
      const ramp = r.rampRange([...range], scale, undefined);
      const asked = r.erddapRamp(ramp);
      const f = ramp.log ? Math.log : (n: number) => n;
      /** The grey level the server draws (measured: rounded down, and no more than 255). */
      const level = (v: number) =>
        Math.max(0, Math.min(255, Math.floor(((f(v) - f(asked.min)) / (f(asked.max) - f(asked.min))) * 255)));
      const step = (f(ramp.max) - f(ramp.min)) / 255;
      for (const v of values)
        expect(Math.abs(f(r.rampValue(level(v), ramp)) - f(v)), `${v}`).toBeLessThanOrEqual(step / 2 + 1e-6);
      // The ends of the scale are inside it; what is beyond them is not.
      expect([level(range[0]), level(range[1])]).toEqual([1, 254]);
      expect(level(ramp.min)).toBe(0);
      expect(level(ramp.max)).toBe(255);
    }
  });
});

describe("remapToMercator", () => {
  it("places latitude rows where Web Mercator has them, without mixing colours", () => {
    const grid = r.parseErddapInfo(info);
    const tile = { z: 1, x: 0, y: 0 };
    const win = r.erddapWindow(grid, tile)!;
    // Source picture: 4 rows from north to south, one value each.
    const src = new Uint32Array(4 * 4).map((_, i) => 10 + Math.floor(i / 4));
    const out = r.remapToMercator(src, 4, 4, grid, win, tile);
    const [lo, hi] = win.lat;
    for (const j of [0, 100, 200, 255]) {
      const lat = r.tileLat((j + 0.5) / 256, 1);
      const rowFromSouth = Math.min(3, Math.floor(((lat - lo) / (hi - lo)) * 4));
      expect(out[j * 256 + 128]).toBe(10 + (3 - rowFromSouth));
    }
    // Equal steps in Mercator are not equal steps in latitude: the middle row is near 66 degrees,
    // in the northern quarter of the picture.
    expect(out[128 * 256]).toBe(10);
  });
});

describe("ERDDAP pictures in the server's own colours", () => {
  const src: ErddapPictureSource = {
    type: "erddap-picture",
    base: "https://e.example/erddap/griddap/eddies",
    variable: "label",
    grid: {
      lat: { min: -59.875, max: 59.875, step: 0.25 },
      lon: { min: -179.875, max: 179.875, step: 0.25 },
    },
    timeOfDay: "00:00",
    colorBar: { palette: "WhiteRedBlack", stops: ["#ffffff", "#020000"], min: 0, max: 5000, scale: "linear" },
    time,
  };
  const tile = { z: 3, x: 2, y: 3 };
  it("asks for the time of day the grids are stamped with, or ERDDAP would draw the next day", () => {
    const url = decodeURIComponent(r.erddapPictureUrl(src, slot, r.erddapWindow(src.grid, tile)!, 512));
    expect(url).toBe(
      "https://e.example/erddap/griddap/eddies.transparentPng?label[(2026-12-20T00:00:00Z)]" +
        "[(-0.125):(41.125)][(-90.125):(-44.875)]&.draw=surface&.vars=longitude|latitude|label" +
        "&.colorBar=WhiteRedBlack|C|Linear|0|5000|&.size=512|512",
    );
  });
  it("uses the slot of an hourly product", () => {
    const at = { date: "2026-12-20", time: "16:00" };
    const url = r.erddapPictureUrl(src, at, r.erddapWindow(src.grid, tile)!, 512);
    expect(decodeURIComponent(url)).toContain("label[(2026-12-20T16:00:00Z)]");
  });
  it("asks for the value at a point, and for none outside the grid", () => {
    expect(decodeURIComponent(r.erddapPointUrl(src, slot, 305, 33.123456)!)).toBe(
      "https://e.example/erddap/griddap/eddies.htmlTable?label[(2026-12-20T00:00:00Z)][(33.1235)][(-55)]",
    );
    expect(r.erddapPointUrl(src, slot, -55, 61)).toBeNull();
    // Within the outermost cell but past its centre, which ERDDAP would refuse.
    expect(decodeURIComponent(r.erddapPointUrl(src, slot, -179.99, 59.95)!)).toContain(
      "[(59.875)][(-179.875)]",
    );
  });
  it("places the picture in the tile: same rows as the repainted sources, a little wider than the tile", () => {
    const win = r.erddapWindow(src.grid, tile)!;
    const s = r.mercatorStrips(100, src.grid, win, tile, 256);
    const perDegree = 256 / 45;
    expect(s.x).toBeCloseTo((win.lon[0] + 90) * perDegree, 6);
    expect(s.width).toBeCloseTo((win.lon[1] - win.lon[0]) * perDegree, 6);
    // One colour per picture row: what remapToMercator puts in a tile row is the row named here.
    const picture = new Uint32Array(100 * 100).map((_, i) => Math.floor(i / 100) + 1);
    const pixels = r.remapToMercator(picture, 100, 100, src.grid, win, tile);
    for (let j = 0; j < 256; j++) expect(pixels[j * 256 + 128]).toBe(s.rows[j]! + 1);
  });
  it("draws nothing beyond the grid", () => {
    const north = { z: 3, x: 2, y: 1 }; // 66.5°N to 79.2°N
    expect(r.erddapWindow(src.grid, north)).toBeNull();
    const edge = { z: 2, x: 1, y: 1 }; // up to 66.5°N, the grid ends at 60°N
    const s = r.mercatorStrips(100, src.grid, r.erddapWindow(src.grid, edge)!, edge, 256);
    expect(s.rows[0]).toBe(-1);
    expect(s.rows[255]).toBeGreaterThan(90);
  });
});

describe("serviceRange", () => {
  it("gives the colour range in the server's units", () => {
    const [a, b] = r.serviceRange([273.15, 310.5], { units: { offset: 273.15 } });
    expect(a).toBeCloseTo(0, 9);
    expect(b).toBeCloseTo(37.35, 9);
    expect(r.serviceRange([1, 5], {})).toEqual([1, 5]);
    expect(r.serviceRange([1, 5], { units: { scale: -1 } })).toEqual([-5, -1]);
  });
});

describe("answers", () => {
  it("reads Copernicus, its legend and ERDDAP", () => {
    expect(r.parseCmemsValue({ features: [{ properties: { value: 0.2 } }] })).toBe(0.2);
    expect(r.parseCmemsValue({ features: [] })).toBeNull();
    const lut = r.parseCmemsLegend(
      `<stop offset="0%" stop-color="rgb(1, 2, 3)"/><stop offset="100%" stop-color="rgb(4, 5, 6)"/>`,
    );
    expect([r.rampStepOf(lut, 1, 2, 3), r.rampStepOf(lut, 4, 5, 6)]).toEqual([255, 0]);
    const json = { table: { columnNames: ["time", "CRW_SST"], rows: [["t", 23.79]] } };
    expect(r.parseErddapValue(json, "CRW_SST")).toBe(23.79);
  });
});
