// Opt-in (LIVE=1): one request to each real service, checking what the sources rely on.
import { describe, expect, it } from "vitest";
import type { CmemsWmtsSource, ErddapImageSource, GibsWmtsSource } from "../core/types";
import { parseColormap } from "./gibsColormap";
import * as r from "./serviceRequests";

const day = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
const slot = { date: day, time: null };
const time = { code: "d", step: "P1D" };
const tile = { z: 3, x: 2, y: 3 };
const get = async (url: string) => {
  const res = await fetch(url, { headers: { Origin: "http://localhost" } });
  expect(res.status, url).toBe(200);
  expect(res.headers.get("access-control-allow-origin"), url).toBe("*");
  return res;
};

describe.skipIf(!process.env["LIVE"])("repainted services (live)", () => {
  it("GIBS tile and colour map", async () => {
    const src: GibsWmtsSource = {
      type: "gibs-wmts",
      url: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GHRSST_L4_MUR_Sea_Surface_Temperature/default/{YYYY}-{MM}-{DD}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png",
      layer: "GHRSST_L4_MUR_Sea_Surface_Temperature",
      maxZoom: 7,
      colormap: "https://gibs.earthdata.nasa.gov/colormaps/v1.3/GHRSST_Sea_Surface_Temperature.xml",
      time,
    };
    expect(parseColormap(await (await get(src.colormap)).text()).classes.length).toBeGreaterThan(200);
    await get(r.gibsTileUrl(src, slot, tile));
  }, 60_000);

  it("Copernicus legend and feature info", async () => {
    const src: CmemsWmtsSource = {
      type: "cmems-wmts",
      url: "https://wmts.marine.copernicus.eu/teroWmts",
      layer:
        "SEALEVEL_GLO_PHY_L4_NRT_008_046/cmems_obs-sl_glo_phy-ssh_nrt_allsat-l4-duacs-0.125deg_P1D_202506/sla",
      maxZoom: 6,
      time,
    };
    expect(r.parseCmemsLegend(await (await get(r.cmemsLegendUrl(src))).text()).size).toBe(256);
    const at = r.tileAt(-70, 30, 6);
    const style = r.cmemsStyle(src, r.rampRange([-0.5, 0.5], "linear", undefined));
    expect(r.parseCmemsValue(await (await get(r.cmemsUrl(src, slot, at, style, at))).json())).not.toBeNull();
  }, 60_000);

  it("ERDDAP info and value", async () => {
    const src: ErddapImageSource = {
      type: "erddap-image",
      base: "https://pae-paha.pacioos.hawaii.edu/erddap/griddap/dhw_5km",
      variable: "CRW_SST",
      time,
    };
    const grid = r.parseErddapInfo(await (await get(r.erddapInfoUrl(src.base))).json());
    expect(grid.lat.descending).toBe(true);
    const json = await (await get(r.erddapValueUrl(src, slot, -70, 30))).json();
    expect(r.parseErddapValue(json, src.variable)).toBeGreaterThan(15);
  }, 90_000);
});
