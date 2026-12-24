// "erddap-image": ERDDAP griddap `.transparentPng`, one request per map tile, as a grey ramp over the
// colour range. The picture is in equal degrees, so it is remapped to Web Mercator and then repainted.
// The grid (spacing, extent, latitude order) is read once from the dataset's info page: the picture runs
// exactly from the first selected grid point to the last, so requests must be aligned to the grid.
import type { ErddapImageSource } from "../../core/types";
import {
  erddapImageUrl,
  erddapInfoUrl,
  erddapRamp,
  erddapWindow,
  parseErddapInfo,
  rampRange,
  rampValue,
  remapToMercator,
  toLayerUnits,
  type Grid,
} from "../../services/serviceRequests";
import { registerLayerFactory } from "../registry";
import { fetchPixels } from "./readPixels";
import { repaintedLayer, type Keyed } from "./repaintedTiles";

/** OpenLayers enlarges tiles past this zoom (tile pixel about 600 m at the equator). */
const MAX_ZOOM = 8;

const grids = new Map<string, Promise<Grid>>();
function loadGrid(base: string, keyed: Keyed): Promise<Grid> {
  let p = grids.get(base);
  if (!p) {
    p = fetch(keyed(erddapInfoUrl(base))).then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseErddapInfo(await res.json());
    });
    p.catch(() => grids.delete(base));
    grids.set(base, p);
  }
  return p;
}

registerLayerFactory("erddap-image", (cfg, inst, state, ctx) => {
  const src = cfg.source as ErddapImageSource;
  return repaintedLayer(cfg, inst, state, ctx, {
    maxZoom: MAX_ZOOM,
    hostUrl: src.base,
    async request(tile, slot, style, keyed) {
      const grid = await loadGrid(src.base, keyed);
      const win = erddapWindow(grid, tile);
      if (!win) return null;
      const ramp = rampRange(style.range, style.scale, src.units);
      const url = erddapImageUrl(src, grid, slot, win, erddapRamp(ramp));
      return {
        url,
        // Grey: the red channel is the ramp step.
        decode: (r) => toLayerUnits(rampValue(r, ramp), src.units),
        async load(signal) {
          const img = await fetchPixels(keyed(url), signal);
          const words = new Uint32Array(img.data.buffer);
          const out = remapToMercator(words, img.width, img.height, grid, win, tile);
          return new Uint8ClampedArray(out.buffer as ArrayBuffer);
        },
      };
    },
  });
});
