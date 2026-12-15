// Data-access URLs: THREDDS fileServer (whole file), THREDDS NetCDF Subset Service (NCSS) and
// ERDDAP griddap (subset .nc and graph page). Pure: no DOM, no OpenLayers.
//
// Ported from the original portal (cwmapping3_4326.min.js `downloadData()` / `buildBox()` /
// `userMapSettings()` and chart_vars.js `openERDDAP()`); `dataAccess.test.ts` checks the output
// against URLs the original code produced (fixtures/data-access-urls.json). File names come from
// the time engine, never from a re-implementation here.
import type { Extent4326, IsoDate, IsoTime, LayerConfig } from "../core/types";
import { buildDatedPart, type DatedPart } from "../time/engine";

export type DataMethod = "fileserver" | "ncss" | "erddap";
/** User Settings → download extent in the original: global / view / drawn rectangle. */
export type ExtentMode = "global" | "view" | "box";

/** What the date bar currently selects. `dateEnd` is the end of a range, or null for one date. */
export interface DataRequest {
  date: IsoDate;
  time: IsoTime | null;
  dateEnd: IsoDate | null;
}

export interface DataLink {
  method: DataMethod;
  url: string;
  /** Suggested file name when the link is saved. */
  filename: string;
}

/** The original's "global" box (`userMapSettings()`): just inside the poles and the antimeridian. */
export const GLOBAL_EXTENT: Extent4326 = [-179.975, -89.9749, 179.975, 89.9749];

/** The original's NCSS tail (`ncssService`): whole-grid stride, lat/lon variables, NetCDF out. */
export const NCSS_SERVICE = "&disableProjSubset=on&horizStride=1&addLatLon=true&accept=netcdf";

export const METHOD_LABELS: Record<DataMethod, string> = {
  fileserver: "Full file (THREDDS)",
  ncss: "Subset (THREDDS NCSS)",
  erddap: "Subset (ERDDAP)",
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Up to 4 decimals, no trailing zeros (about 10 m). */
export function formatCoord(n: number): string {
  return String(Math.round(n * 1e4) / 1e4);
}

/** Clamp to the valid lon/lat range and order the corners; keeps requests the servers accept. */
export function normalizeExtent(e: Extent4326): Extent4326 {
  const [a, b, c, d] = e;
  const west = clamp(Math.min(a, c), -180, 180);
  const east = clamp(Math.max(a, c), -180, 180);
  const south = clamp(Math.min(b, d), -90, 90);
  const north = clamp(Math.max(b, d), -90, 90);
  return [west, south, east, north];
}

export function extentLabel(e: Extent4326): string {
  const [w, s, ea, n] = e.map(formatCoord);
  return `W ${w}, S ${s}, E ${ea}, N ${n}`;
}

function timeTemplate(cfg: LayerConfig) {
  return "time" in cfg.source ? cfg.source.time : undefined;
}

/** Dated file path (and aggregation TIME parameter) from the time engine; null when not file-per-date. */
export function datedFile(cfg: LayerConfig, req: DataRequest): DatedPart | null {
  const t = timeTemplate(cfg);
  return t ? buildDatedPart(t, req.date, req.time) : null;
}

const lastSegment = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** Whole-file download: fileServer base + the dated path. Aggregations (TIME=) are not files. */
export function fileServerUrl(cfg: LayerConfig, req: DataRequest): DataLink | null {
  const base = cfg.data?.fileServer;
  const d = datedFile(cfg, req);
  if (!base || !d || !d.path || d.path.endsWith("/") || d.params["TIME"]) return null;
  return { method: "fileserver", url: base + d.path, filename: lastSegment(d.path) };
}

/**
 * NCSS service root. The original builds it from the WMS base (`threddsBase.replace("wms","ncss")`);
 * the catalog's own `ncSubset` field is sometimes a different (aggregation) path that does not serve
 * the dated file, so the WMS base wins and `data.ncss` is the fallback for other source types.
 */
function ncssBase(cfg: LayerConfig): string | undefined {
  if (cfg.source.type === "thredds-wms") {
    const b = cfg.source.base.replace("/thredds/wms/", "/thredds/ncss/");
    if (b !== cfg.source.base) return b;
  }
  return cfg.data?.ncss;
}

/** NCSS subset: base + path + `?var=…` + north/west/east/south + the fixed service options. */
export function ncssUrl(cfg: LayerConfig, req: DataRequest, extent: Extent4326): DataLink | null {
  const base = cfg.data?.ncss ? ncssBase(cfg) : undefined;
  const vars = cfg.data?.ncssVars;
  const d = datedFile(cfg, req);
  if (!base || !vars || !d || !d.path || d.path.endsWith("/")) return null;
  const [w, s, e, n] = normalizeExtent(extent).map(formatCoord);
  const time = d.params["TIME"] ? `&time=${encodeURIComponent(d.params["TIME"])}` : "";
  const name = lastSegment(d.path);
  return {
    method: "ncss",
    url: `${base}${d.path}?${vars}&north=${n}&west=${w}&east=${e}&south=${s}${time}${NCSS_SERVICE}`,
    filename: name.replace(/(\.nc4?)?$/, "_subset.nc"),
  };
}

/** Filled ERDDAP griddap template: SSSS/EEEE → dates, corner tokens → the extent. */
function fillErddap(template: string, start: IsoDate, end: IsoDate, extent: Extent4326): string {
  const [w, s, e, n] = normalizeExtent(extent).map(formatCoord) as [string, string, string, string];
  return template
    .replace("SSSS", start)
    .replace("EEEE", end)
    .replaceAll("LOWERLAT", s)
    .replaceAll("UPPERLAT", n)
    .replaceAll("WESTLON", w)
    .replaceAll("EASTLON", e);
}

/** `.../griddap/<id>[.ext]?<query>` split into its pieces. */
export function splitErddap(url: string): { root: string; id: string; query: string } | null {
  const m = /^(.*\/griddap\/)([^/?.]+)(?:\.[a-z0-9]+)?(?:\?(.*))?$/i.exec(url);
  return m ? { root: m[1] ?? "", id: m[2] ?? "", query: m[3] ?? "" } : null;
}

/** ERDDAP subset (.nc) for the date or date range. Templates without a file type get `.nc`. */
export function erddapSubsetUrl(cfg: LayerConfig, req: DataRequest, extent: Extent4326): DataLink | null {
  const tpl = cfg.data?.erddapSubset;
  if (!tpl) return null;
  const parts = splitErddap(tpl);
  if (!parts) return null;
  const end = req.dateEnd && req.dateEnd > req.date ? req.dateEnd : req.date;
  const filled = fillErddap(parts.query, req.date, end, extent);
  const stamp = end === req.date ? req.date : `${req.date}_${end}`;
  return {
    method: "erddap",
    url: `${parts.root}${parts.id}.nc?${filled}`,
    filename: `${parts.id}_${stamp}_subset.nc`,
  };
}

/** ERDDAP graph page for the start date and extent (graphs draw one time step). */
export function erddapGraphUrl(cfg: LayerConfig, req: DataRequest, extent: Extent4326): string | null {
  const tpl = cfg.data?.erddapSubset;
  const parts = tpl ? splitErddap(tpl) : null;
  if (!parts) return null;
  const filled = fillErddap(parts.query, req.date, req.date, extent);
  const variable = /^[^[%]+/.exec(filled)?.[0];
  if (!variable) return null;
  return `${parts.root}${parts.id}.graph?${filled}&.draw=surface&.vars=longitude%7Clatitude%7C${variable}`;
}

/** The dataset's ERDDAP page (no query), for layers that name an `erddapId` but no subset template. */
export function erddapPageUrl(cfg: LayerConfig, fallbackBase?: string): string | null {
  const id = cfg.data?.erddapId;
  if (!id) return null;
  const tpl = cfg.data?.erddapSubset;
  const root = (tpl ? splitErddap(tpl)?.root : undefined) ?? fallbackBase;
  return root ? `${root}${id}.graph` : null;
}

/** The link the ERDDAP button opens: graph for the date and extent, else the dataset page. */
export function erddapLink(
  cfg: LayerConfig,
  req: DataRequest,
  extent: Extent4326,
  fallbackBase?: string,
): string | null {
  return erddapGraphUrl(cfg, req, extent) ?? erddapPageUrl(cfg, fallbackBase);
}

/** True when the layer's config has anything to download. Cheap: no date needed. */
export function hasDownloads(cfg: LayerConfig): boolean {
  const d = cfg.data;
  if (!d) return false;
  return Boolean(d.fileServer || (d.ncss && d.ncssVars) || d.erddapSubset);
}

export function hasErddap(cfg: LayerConfig): boolean {
  return Boolean(cfg.data?.erddapId || cfg.data?.erddapSubset);
}

/** Every download available for the layer on this date, in menu order. */
export function downloadLinks(cfg: LayerConfig, req: DataRequest, extent: Extent4326): DataLink[] {
  return [fileServerUrl(cfg, req), ncssUrl(cfg, req, extent), erddapSubsetUrl(cfg, req, extent)].filter(
    (l): l is DataLink => l !== null,
  );
}

/**
 * The link the cart button adds, as the original chose it: global extent → the whole file; view or
 * drawn box → NCSS. Falls back to whatever the product offers (aggregations only have ERDDAP).
 */
export function defaultLink(
  cfg: LayerConfig,
  req: DataRequest,
  mode: ExtentMode,
  extent: Extent4326,
): DataLink | null {
  const order: DataMethod[] =
    mode === "global" ? ["fileserver", "ncss", "erddap"] : ["ncss", "erddap", "fileserver"];
  const links = downloadLinks(cfg, req, extent);
  for (const m of order) {
    const l = links.find((x) => x.method === m);
    if (l) return l;
  }
  return null;
}
