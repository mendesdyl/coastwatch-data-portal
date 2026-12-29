// Requests to the services whose pixels we repaint (GIBS, Copernicus Marine WMTS, ERDDAP images), pure:
// URLs, tile geometry, the grey-ramp ranges and the parsers for what the services say about themselves.
import { isSubDaily, parseStep } from "../core/steps";
import type {
  AppState,
  CmemsWmtsSource,
  ErddapImageSource,
  ErddapPictureSource,
  Grid,
  GridAxis,
  GibsWmtsSource,
  IsoDate,
  IsoTime,
  LayerInstance,
  ScaleType,
  ThreddsWmsSource,
  TimeTemplate,
  ValueUnits,
} from "../core/types";
import { fillTileTokens, fillTimeTokens, snapTime } from "../time/template";

export interface ServiceSlot {
  date: IsoDate;
  /** Null for daily and longer products. */
  time: IsoTime | null;
}

export function serviceSlot(
  t: TimeTemplate,
  inst: Pick<LayerInstance, "date">,
  state: Pick<AppState, "date" | "time">,
): ServiceSlot {
  const step = parseStep(t.step);
  const date = inst.date ?? state.date;
  if (!step || !isSubDaily(step)) return { date, time: null };
  return { date, time: snapTime(state.time ?? "00:00", step.minutes) };
}

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

export const toLayerUnits = (v: number, u: ValueUnits | undefined): number =>
  v * (u?.scale ?? 1) + (u?.offset ?? 0);
export const toServiceUnits = (v: number, u: ValueUnits | undefined): number =>
  (v - (u?.offset ?? 0)) / (u?.scale ?? 1);

/** The layer's colour range as a map server that works in other units wants it, lowest first. */
export function serviceRange(
  range: readonly [number, number],
  src: Pick<ThreddsWmsSource, "units">,
): [number, number] {
  const [a, b] = [toServiceUnits(range[0], src.units), toServiceUnits(range[1], src.units)];
  return a <= b ? [a, b] : [b, a];
}

/**
 * The range to ask a grey-ramp service for, in service units, so that of its 256 steps number 1 is
 * exactly the colour range's minimum and number 254 its maximum. Steps 0 and 255 (where the service clamps
 * everything further out) then decode to values below and above the range. The request follows the colour
 * range and scale only, so palette, crop and out-of-range changes repaint without fetching.
 */
export function rampRange(
  range: [number, number],
  scale: ScaleType,
  units: ValueUnits | undefined,
): { min: number; max: number; log: boolean } {
  const a = toServiceUnits(range[0], units);
  const b = toServiceUnits(range[1], units);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const fmt = (n: number) => Number(n.toPrecision(10));
  if (scale === "log" && lo > 0) {
    const k = (hi / lo) ** (1 / 253);
    return { min: fmt(lo / k), max: fmt(hi * k), log: true };
  }
  const step = (hi - lo) / 253;
  return { min: fmt(lo - step), max: fmt(hi + step), log: false };
}

/** Service value of ramp step 0..255. */
export function rampValue(i: number, ramp: { min: number; max: number; log: boolean }): number {
  const t = i / 255;
  return ramp.log ? ramp.min * (ramp.max / ramp.min) ** t : ramp.min + t * (ramp.max - ramp.min);
}

// ---------- Web Mercator tiles ----------

/** Longitude of a horizontal position, in tiles from the left edge at zoom z. */
export const tileLon = (x: number, z: number): number => (x / 2 ** z) * 360 - 180;
/** Latitude of a vertical position, in tiles from the top edge at zoom z. */
export const tileLat = (y: number, z: number): number =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

/** The tile holding a point, and the pixel inside it. */
export function tileAt(lon: number, lat: number, z: number): TileCoord & { i: number; j: number } {
  const n = 2 ** z;
  const wrapped = ((((lon + 180) % 360) + 360) % 360) / 360;
  const phi = (Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI) / 180;
  const fy = (1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2;
  const px = Math.min(n * 256 - 1, Math.floor(wrapped * n * 256));
  const py = Math.min(n * 256 - 1, Math.max(0, Math.floor(fy * n * 256)));
  return { z, x: Math.floor(px / 256), y: Math.floor(py / 256), i: px % 256, j: py % 256 };
}

// ---------- GIBS ----------

export function gibsTileUrl(src: GibsWmtsSource, slot: ServiceSlot, tile: TileCoord): string {
  return fillTileTokens(fillTimeTokens(src.url, slot.date, slot.time), tile, 2 ** tile.z);
}

// ---------- Copernicus Marine ----------

/** The colour map asked for and inverted: 256 distinct colours, so no two ramp steps look alike. */
export const CMEMS_CMAP = "turbo";

function cmemsTime(src: CmemsWmtsSource, slot: ServiceSlot): string {
  const date = (parseStep(src.time.step)?.months ?? 0) > 0 ? `${slot.date.slice(0, 7)}-01` : slot.date;
  return `${date}T${slot.time ?? "00:00"}:00.000Z`;
}

function query(base: string, pairs: Array<[string, string | number]>): string {
  // Left readable on purpose: the service takes "/", ":" and "," as they are.
  const enc = (v: string) =>
    encodeURIComponent(v).replace(/%2F/g, "/").replace(/%3A/g, ":").replace(/%2C/g, ",");
  return `${base}?${pairs.map(([k, v]) => `${k}=${enc(String(v))}`).join("&")}`;
}

export function cmemsStyle(src: CmemsWmtsSource, ramp: { min: number; max: number; log: boolean }): string {
  if (src.vector) return `cmap:${CMEMS_CMAP},range:${ramp.min}/${ramp.max},vectorStyle:vector`;
  return `cmap:${CMEMS_CMAP},range:${ramp.min}/${ramp.max}${ramp.log ? ",logScale" : ""}`;
}

export function cmemsUrl(
  src: CmemsWmtsSource,
  slot: ServiceSlot,
  tile: TileCoord,
  style: string,
  info?: { i: number; j: number },
): string {
  return query(src.url, [
    ["SERVICE", "WMTS"],
    ["VERSION", "1.0.0"],
    ["REQUEST", info ? "GetFeatureInfo" : "GetTile"],
    ["LAYER", src.layer],
    ["STYLE", style],
    ["FORMAT", "image/png"],
    ["TILEMATRIXSET", "EPSG:3857"],
    ["TILEMATRIX", tile.z],
    ["TILEROW", tile.y],
    ["TILECOL", tile.x],
    ["TIME", cmemsTime(src, slot)],
    ...(info
      ? ([
          ["INFOFORMAT", "application/json"],
          ["I", info.i],
          ["J", info.j],
        ] as Array<[string, string | number]>)
      : []),
  ]);
}

export function cmemsLegendUrl(src: CmemsWmtsSource): string {
  return query(src.url, [
    ["SERVICE", "WMTS"],
    ["VERSION", "1.0.0"],
    ["REQUEST", "GetLegend"],
    ["LAYER", src.layer],
    ["FORMAT", "image/svg+xml"],
    ["STYLE", `cmap:${CMEMS_CMAP}`],
  ]);
}

const rgbKey = (r: number, g: number, b: number) => (r << 16) | (g << 8) | b;

/** The legend SVG's gradient (top = maximum) as colour -> ramp step 0..255. */
export function parseCmemsLegend(svg: string): Map<number, number> {
  const out = new Map<number, number>();
  const re = /offset="([\d.]+)%"\s+stop-color="rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)"/g;
  for (const m of svg.matchAll(re)) {
    out.set(rgbKey(Number(m[2]), Number(m[3]), Number(m[4])), Math.round((1 - Number(m[1]) / 100) * 255));
  }
  if (out.size < 2) throw new Error("Not a colour legend.");
  return out;
}

export const rampStepOf = (lut: Map<number, number>, r: number, g: number, b: number): number | undefined =>
  lut.get(rgbKey(r, g, b));

/** The value in a GetFeatureInfo answer; null when the cell has none. */
export function parseCmemsValue(json: unknown): number | null {
  const features = (json as { features?: Array<{ properties?: { value?: unknown } }> } | null)?.features;
  if (!Array.isArray(features)) throw new Error("Not a GetFeatureInfo response.");
  const v = features[0]?.properties?.value;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

// ---------- ERDDAP ----------

export const erddapInfoUrl = (base: string): string => `${base.replace("/griddap/", "/info/")}/index.json`;

/** Latitude and longitude axes from ERDDAP's `/info/<id>/index.json` (evenly spaced grids only). */
export function parseErddapInfo(json: unknown): Grid {
  const rows = (json as { table?: { rows?: string[][] } } | null)?.table?.rows ?? [];
  const axis = (name: string): GridAxis => {
    const dim = rows.find((r) => r[0] === "dimension" && r[1] === name)?.[4] ?? "";
    const range = rows.find((r) => r[0] === "attribute" && r[1] === name && r[2] === "actual_range")?.[4];
    const n = Number(/nValues=(\d+)/.exec(dim)?.[1]);
    const spacing = Number(/averageSpacing=(-?[\d.E-]+)/.exec(dim)?.[1]);
    const [a, b] = (range ?? "").split(",").map(Number);
    if (!(n > 1) || !spacing || a === undefined || b === undefined || Number.isNaN(a + b))
      throw new Error(`No usable ${name} axis.`);
    const min = Math.min(a, b);
    const max = Math.max(a, b);
    return { min, max, step: (max - min) / (n - 1), descending: spacing < 0 };
  };
  return { lat: axis("latitude"), lon: axis("longitude") };
}

/**
 * The grid coordinates to ask for so the picture covers [from, to]: the grid points just outside it,
 * within the axis. ERDDAP's picture runs exactly from the first selected point to the last one.
 */
export function axisWindow(axis: GridAxis, from: number, to: number): [number, number] | null {
  if (to < axis.min || from > axis.max) return null;
  const n = Math.round((axis.max - axis.min) / axis.step);
  let a = Math.max(0, Math.min(n, Math.floor((from - axis.min) / axis.step)));
  let b = Math.max(0, Math.min(n, Math.ceil((to - axis.min) / axis.step)));
  if (a === b) [a, b] = a < n ? [a, a + 1] : [a - 1, a];
  const at = (i: number) => Number((axis.min + i * axis.step).toFixed(6));
  return [at(a), at(b)];
}

export interface ErddapWindow {
  lat: [number, number];
  lon: [number, number];
}

/** What a tile needs from the grid, or null when the tile is outside the dataset. */
export function erddapWindow(grid: Grid, tile: TileCoord): ErddapWindow | null {
  let w = tileLon(tile.x, tile.z);
  let e = tileLon(tile.x + 1, tile.z);
  // 0..360 datasets: western tiles move up by a turn; a tile holding both halves takes the whole circle.
  if (grid.lon.max > 180) {
    if (e <= 0) [w, e] = [w + 360, e + 360];
    else if (w < 0) [w, e] = [0, 360];
  }
  const lat = axisWindow(grid.lat, tileLat(tile.y + 1, tile.z), tileLat(tile.y, tile.z));
  const lon = axisWindow(grid.lon, w, e);
  return lat && lon ? { lat, lon } : null;
}

function erddapTime(slot: ServiceSlot): string {
  return `${slot.date}T${slot.time ? `${slot.time}:00` : "12:00:00"}Z`;
}

/** ERDDAP rejects a raw "[" in the query; only what must be escaped is, so URLs stay readable. */
const escapeQuery = (q: string) =>
  q.replace(/[[\]|]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * The colour range to ask ERDDAP for. It rounds a value down to a grey level (measured 2026-12-24 on
 * PacIOOS dhw_5km), where Copernicus rounds to the nearest: half a step lower makes the two alike. Without
 * it a value at the very bottom of the scale, such as 0 heat stress, comes back as "below the scale".
 */
export function erddapRamp<T extends { min: number; max: number; log: boolean }>(ramp: T): T {
  const fmt = (n: number) => Number(n.toPrecision(10));
  if (ramp.log) {
    const k = (ramp.max / ramp.min) ** (0.5 / 255);
    return { ...ramp, min: fmt(ramp.min / k), max: fmt(ramp.max / k) };
  }
  const half = (ramp.max - ramp.min) / 510;
  return { ...ramp, min: fmt(ramp.min - half), max: fmt(ramp.max - half) };
}

export function erddapImageUrl(
  src: ErddapImageSource,
  grid: Grid,
  slot: ServiceSlot,
  win: ErddapWindow,
  ramp: { min: number; max: number; log: boolean },
): string {
  const q = surfaceQuery(src, grid, slot, win, { palette: "BlackWhite", ...ramp });
  return `${src.base}.transparentPng?${escapeQuery(`${q}&.size=256|256`)}`;
}

type Selected = Pick<ErddapImageSource, "variable" | "extraDims">;

function surfaceQuery(
  src: Selected,
  grid: Grid,
  slot: ServiceSlot,
  win: ErddapWindow,
  bar: { palette: string; min: number; max: number; log: boolean },
): string {
  const sel = ([lo, hi]: [number, number], a: GridAxis) =>
    a.descending ? `[(${hi}):(${lo})]` : `[(${lo}):(${hi})]`;
  return (
    `${src.variable}[(${erddapTime(slot)})]${src.extraDims ?? ""}${sel(win.lat, grid.lat)}${sel(win.lon, grid.lon)}` +
    `&.draw=surface&.vars=longitude|latitude|${src.variable}` +
    `&.colorBar=${bar.palette}|C|${bar.log ? "Log" : "Linear"}|${bar.min}|${bar.max}|`
  );
}

/** The time the grids of a daily product are stamped with. */
const stamp = (src: ErddapPictureSource, slot: ServiceSlot): ServiceSlot => ({
  date: slot.date,
  time: slot.time ?? src.timeOfDay ?? null,
});

const pictureQuery = (src: ErddapPictureSource, slot: ServiceSlot, win: ErddapWindow): string => {
  const { palette, min, max, scale } = src.colorBar;
  return surfaceQuery(src, src.grid, stamp(src, slot), win, { palette, min, max, log: scale === "log" });
};

/** The picture of `win` in the server's own colours, `size` pixels square. */
export const erddapPictureUrl = (
  src: ErddapPictureSource,
  slot: ServiceSlot,
  win: ErddapWindow,
  size: number,
): string =>
  `${src.base}.transparentPng?${escapeQuery(`${pictureQuery(src, slot, win)}&.size=${size}|${size}`)}`;

/** ERDDAP's table with the value nearest to a point, or null outside the grid. */
export function erddapPointUrl(
  src: ErddapPictureSource,
  slot: ServiceSlot,
  lon: number,
  lat: number,
  format: "htmlTable" | "json" = "htmlTable",
): string | null {
  const x = ((((lon + 180) % 360) + 360) % 360) - 180;
  const inside = (v: number, a: GridAxis) => v >= a.min - a.step / 2 && v <= a.max + a.step / 2;
  if (!inside(x, src.grid.lon) || !inside(lat, src.grid.lat)) return null;
  // ERDDAP refuses a point past the outermost cell centre, even within that cell.
  const at = (v: number, a: GridAxis) => `[(${Number(Math.min(a.max, Math.max(a.min, v)).toFixed(4))})]`;
  const time = erddapTime(stamp(src, slot));
  return `${src.base}.${format}?${escapeQuery(`${src.variable}[(${time})]${src.extraDims ?? ""}${at(lat, src.grid.lat)}${at(x, src.grid.lon)}`)}`;
}

/**
 * Where a picture that runs exactly over `win` goes in a Web Mercator tile of `size` pixels: its left edge and
 * width in tile pixels, and for each tile row the picture row (of `srcH`) to draw there, -1 for none.
 */
export function mercatorStrips(
  srcH: number,
  grid: Grid,
  win: ErddapWindow,
  tile: TileCoord,
  size: number,
): { x: number; width: number; rows: Int32Array } {
  const west = tileLon(tile.x, tile.z);
  const perDegree = size / (tileLon(tile.x + 1, tile.z) - west);
  const rows = new Int32Array(size);
  for (let j = 0; j < size; j++) {
    const up = pixelAt(
      tileLat(tile.y + (j + 0.5) / size, tile.z),
      win.lat[0],
      win.lat[1],
      grid.lat.step / 2,
      srcH,
    );
    rows[j] = up < 0 ? -1 : srcH - 1 - up; // north is at the top of the picture
  }
  return { x: (win.lon[0] - west) * perDegree, width: (win.lon[1] - win.lon[0]) * perDegree, rows };
}

export function erddapValueUrl(src: ErddapImageSource, slot: ServiceSlot, lon: number, lat: number): string {
  const wrapped = ((((lon + 180) % 360) + 360) % 360) - 180;
  const x = src.lon360 && wrapped < 0 ? wrapped + 360 : wrapped;
  const q = `${src.variable}[(${erddapTime(slot)})]${src.extraDims ?? ""}[(${lat.toFixed(5)})][(${x.toFixed(5)})]`;
  return `${src.base}.json?${escapeQuery(q)}`;
}

/** The value in a `.json` answer for one cell; null when it has none. */
export function parseErddapValue(json: unknown, variable: string): number | null {
  const table = (json as { table?: { columnNames?: string[]; rows?: unknown[][] } } | null)?.table;
  const i = table?.columnNames?.indexOf(variable) ?? -1;
  if (i < 0) throw new Error("Not an ERDDAP table.");
  const v = table?.rows?.[0]?.[i];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Pixel (of `n`) that holds the coordinate in a picture running over [from, to]; -1 beyond `pad` outside it. */
const pixelAt = (v: number, from: number, to: number, pad: number, n: number): number =>
  v < from - pad || v > to + pad
    ? -1
    : Math.max(0, Math.min(n - 1, Math.floor(((v - from) / (to - from)) * n)));

/**
 * Turn an ERDDAP picture (equal steps in longitude and latitude, running exactly over `win`) into a Web
 * Mercator tile of `size` pixels, taking the nearest source pixel (colours must not be mixed before they
 * are decoded). Pixels further than half a grid cell from the window are left transparent.
 */
export function remapToMercator(
  src: Uint32Array,
  srcW: number,
  srcH: number,
  grid: Grid,
  win: ErddapWindow,
  tile: TileCoord,
  size = 256,
): Uint32Array {
  const out = new Uint32Array(size * size);
  const cols = new Int32Array(size);
  for (let i = 0; i < size; i++) {
    let lon = tileLon(tile.x + (i + 0.5) / size, tile.z);
    if (grid.lon.max > 180 && lon < 0) lon += 360;
    cols[i] = pixelAt(lon, win.lon[0], win.lon[1], grid.lon.step / 2, srcW);
  }
  for (let j = 0; j < size; j++) {
    const lat = tileLat(tile.y + (j + 0.5) / size, tile.z);
    const up = pixelAt(lat, win.lat[0], win.lat[1], grid.lat.step / 2, srcH);
    if (up < 0) continue;
    const row = (srcH - 1 - up) * srcW; // north is at the top of the picture
    for (let i = 0; i < size; i++) {
      const c = cols[i] as number;
      if (c >= 0) out[j * size + i] = src[row + c] as number;
    }
  }
  return out;
}
