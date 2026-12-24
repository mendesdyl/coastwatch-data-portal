// "erddap-picture": an ERDDAP griddap picture in the server's own colours, for servers that send no CORS
// headers: their answers may be shown but not read. So the grid comes from config instead of the info page, and
// the picture (equal degrees) is fitted to Web Mercator by drawing it row by row, never reading a pixel.
// The canvas this taints is only drawn from, like any other image without CORS (src/map/CLAUDE.md).
import type ImageTile from "ol/ImageTile";
import TileLayer from "ol/layer/Tile";
import XYZ from "ol/source/XYZ";
import TileState from "ol/TileState";
import type { ErddapPictureSource } from "../../core/types";
import { registerLegendBuilder } from "../../services/legend";
import {
  erddapLegendUrl,
  erddapPictureUrl,
  erddapWindow,
  mercatorStrips,
  serviceSlot,
  type TileCoord,
} from "../../services/serviceRequests";
import { registerLayerFactory } from "../registry";
import { focusTiles, wasCancelled } from "../tileFocus";
import { hideWhite } from "./hideWhite";
import { reportTiles } from "./tileReports";

/** Large tiles: these servers take seconds per picture, whatever its size. */
const SIZE = 512;
const MAX_ZOOM = 8;

const coordOf = (url: string): TileCoord => {
  const [z, x, y] = url
    .slice(url.indexOf("#") + 1)
    .split("/")
    .map(Number) as [number, number, number];
  return { z, x, y };
};

function toMercator(img: HTMLImageElement, src: ErddapPictureSource, tile: TileCoord): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const win = erddapWindow(src.grid, tile);
  const g = canvas.getContext("2d");
  if (!win || !g) return canvas;
  g.imageSmoothingEnabled = false; // colours stand for values: never mix them
  const { x, width, rows } = mercatorStrips(img.naturalHeight, src.grid, win, tile, SIZE);
  rows.forEach((row, j) => {
    if (row >= 0) g.drawImage(img, 0, row, img.naturalWidth, 1, x, j, width, 1);
  });
  return canvas;
}

registerLayerFactory("erddap-picture", (cfg, inst, state, ctx) => {
  const src = cfg.source as ErddapPictureSource;
  let slot = serviceSlot(src.time, inst, state);
  const keyOf = () => `${slot.date} ${slot.time ?? ""}`;
  const urlFor = (tc: number[] | null) => {
    if (!tc) return undefined;
    const [z, x, y] = tc as [number, number, number];
    const win = erddapWindow(src.grid, { z, x, y });
    return win ? `${erddapPictureUrl(src, slot, win, SIZE)}#${z}/${x}/${y}` : undefined;
  };
  const source = new XYZ({
    tileUrlFunction: urlFor,
    tileSize: SIZE,
    maxZoom: MAX_ZOOM,
    attributions: cfg.attribution,
    transition: 0,
    tileLoadFunction: (t, url) => {
      const tile = t as ImageTile;
      const img = new Image();
      const onChange = () => {
        if (wasCancelled(tile)) img.src = "";
      };
      const done = () => tile.removeEventListener("change", onChange);
      img.onload = () => {
        done();
        if (!wasCancelled(tile)) tile.setImage(toMercator(img, src, coordOf(url)));
      };
      img.onerror = () => {
        done();
        if (!wasCancelled(tile)) tile.setState(TileState.ERROR);
      };
      tile.addEventListener("change", onChange);
      img.src = url.slice(0, url.indexOf("#"));
    },
  });
  const layer = new TileLayer({ source, ...(src.hideWhite ? { className: `cw-picture-${inst.uid}` } : {}) });
  if (src.hideWhite) hideWhite(layer);
  const reports = reportTiles(source, ctx, inst.uid, cfg.shortTitle ?? cfg.title);
  const unfocus = focusTiles(source, layer, ctx);
  return {
    layer,
    update(next, st) {
      const before = keyOf();
      slot = serviceSlot(src.time, next, st);
      if (keyOf() === before) return;
      reports.reset();
      source.setTileUrlFunction(urlFor, keyOf());
    },
    dispose() {
      unfocus();
      reports.dispose();
      source.dispose();
    },
  };
});

registerLegendBuilder("erddap-picture", (cfg, inst, state) => {
  const src = cfg.source as ErddapPictureSource;
  return erddapLegendUrl(src, serviceSlot(src.time, inst, state));
});
