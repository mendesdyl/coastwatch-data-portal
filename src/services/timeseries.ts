// Time series at a point from ERDDAP griddap: URL builders, the date-window rules and a parser for
// ERDDAP's JSON table. Pure: no DOM, no OpenLayers, no fetch.
//
// Ported from the original portal's `buildTimeSeriesURL()` (chart_vars.js). A layer's `data.timeseries`
// template is the original's `ncPlotVar`: `…/griddap/<id>.json?<var>[(SSSST12:00:00Z):(EEEET12:00:00Z)][(PPPP)][(GGGG)]`
// where SSSS/EEEE are the first and last date, PPPP the latitude and GGGG the longitude.
// `timeseries.test.ts` checks `fillTimeseries()` against what the original function produced
// (fixtures/timeseries-urls.json). The PNG, CSV and other forms only change the file type.
import { addDays, isIsoDate } from "../core/dates";
import type { IsoDate, LayerConfig, LonLat } from "../core/types";
import { formatCoord, splitErddap } from "./dataAccess";
import type { ErddapCoverage } from "./snapshots";

/** Days before the selected date that the default window starts (the portal's "minus 15 days"). */
export const DEFAULT_WINDOW_DAYS = 15;

export interface DateWindow {
  start: IsoDate;
  end: IsoDate;
}

/** Where a time series is read: a point and a window. */
export interface SeriesRequest extends DateWindow {
  lat: number;
  lon: number;
}

export type SeriesFormat = "png" | "csv" | "json" | "graph" | "htmlTable" | "xhtml";

export function hasTimeseries(cfg: LayerConfig): boolean {
  return Boolean(cfg.data?.timeseries && splitErddap(cfg.data.timeseries));
}

/**
 * The original's substitution, character for character: the first SSSS and EEEE become the window's
 * dates, every PPPP the latitude and every GGGG the longitude.
 */
export function fillTimeseries(
  template: string,
  w: DateWindow,
  lat: number | string,
  lon: number | string,
): string {
  let s = template.replace("SSSS", w.start).replace("EEEE", w.end);
  if (s.includes("PPPP")) s = s.replaceAll("PPPP", String(lat));
  if (s.includes("GGGG")) s = s.replaceAll("GGGG", String(lon));
  return s;
}

/** Longitude wrapped into [-180, 180) and latitude clamped to ±90, rounded to 4 decimals. */
export function normalizePoint(lon: number, lat: number): LonLat {
  const wrapped = ((((lon + 180) % 360) + 360) % 360) - 180;
  const clampedLat = Math.min(90, Math.max(-90, lat));
  return [Number(formatCoord(wrapped)), Number(formatCoord(clampedLat))];
}

const PNG_STYLE = "&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420";

/**
 * The ERDDAP request for the series in one file type. `png` is a ready-made graph (an `<img>` needs no
 * CORS), `csv` and `json` are the data, `graph` the interactive ERDDAP page. Null when the layer has no
 * `data.timeseries` template.
 */
export function timeseriesUrl(cfg: LayerConfig, req: SeriesRequest, format: SeriesFormat): string | null {
  const tpl = cfg.data?.timeseries;
  const parts = tpl ? splitErddap(tpl) : null;
  if (!parts) return null;
  const filled = fillTimeseries(parts.query, req, formatCoord(req.lat), formatCoord(req.lon));
  return `${parts.root}${parts.id}.${format}?${filled}${format === "png" ? PNG_STYLE : ""}`;
}

/**
 * An ERDDAP link for one point and date (the popup's "Open value in ERDDAP"): the time-series template
 * for a one-day window, else the subset template cut to the point. Null when the layer has neither.
 * `format` is `htmlTable` (the full ERDDAP page, the link) or `xhtml` (only the table, what the popup frames).
 */
export function pointErddapUrl(
  cfg: LayerConfig,
  date: IsoDate,
  lon: number,
  lat: number,
  format: "htmlTable" | "xhtml" = "htmlTable",
): string | null {
  const [x, y] = normalizePoint(lon, lat);
  const series = timeseriesUrl(cfg, { start: date, end: date, lat: y, lon: x }, format);
  if (series) return series;
  const parts = cfg.data?.erddapSubset ? splitErddap(cfg.data.erddapSubset) : null;
  if (!parts) return null;
  const [sx, sy] = [formatCoord(x), formatCoord(y)];
  const q = parts.query
    .replace("SSSS", date)
    .replace("EEEE", date)
    .replaceAll("LOWERLAT", sy)
    .replaceAll("UPPERLAT", sy)
    .replaceAll("WESTLON", sx)
    .replaceAll("EASTLON", sx);
  return `${parts.root}${parts.id}.${format}?${q}`;
}

// ---------- ERDDAP coverage ----------
// NOAA's ERDDAP copy of a product can lag the THREDDS files the map draws, so a link for the selected date
// can be a 404. public/snapshots/erddap.json gives each dataset's maxTime and average time step; ERDDAP snaps
// a requested time to the nearest step and answers up to half a step past maxTime (verified live: an 8-day
// dataset ending Jun 26 12:00Z still answered Jun 30 12:03Z), refusing anything later.

/** The ERDDAP time (UTC ms) a template asks for once SSSS and EEEE are `date`: the latest placeholder's time of day ("SSSST12:00:00Z", URL-encoded or not), midnight when it gives none. */
export function requestedTime(tpl: string, date: IsoDate): number {
  let latest = Number.NaN;
  for (const m of tpl.matchAll(/(?:SSSS|EEEE)([^)\]&]*)/g)) {
    let suffix = m[1] ?? "";
    try {
      suffix = decodeURIComponent(suffix);
    } catch {
      /* keep it as written */
    }
    const t = /^T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(suffix);
    const ms = Date.parse(`${date}T${t ? `${t[1]}:${t[2]}:${t[3] ?? "00"}` : "00:00:00"}Z`);
    if (Number.isNaN(latest) || ms > latest) latest = ms;
  }
  return Number.isNaN(latest) ? Date.parse(`${date}T00:00:00Z`) : latest;
}

/** Whether ERDDAP answers `tpl` filled with `date` (at most half a time step past its maxTime). True when maxTime can't be read. */
export function erddapAnswers(tpl: string, date: IsoDate, cov: ErddapCoverage): boolean {
  const max = Date.parse(cov.maxTime);
  if (Number.isNaN(max)) return true;
  return requestedTime(tpl, date) <= max + ((cov.timeSpacing ?? 0) * 1000) / 2;
}

/** The newest date `tpl` can ask ERDDAP for: maxTime's day, or the day before when the template's time of day lands too far past maxTime. */
export function erddapNewestDate(tpl: string, cov: ErddapCoverage): IsoDate | null {
  const day = cov.maxTime.slice(0, 10);
  if (!isIsoDate(day)) return null;
  return erddapAnswers(tpl, day, cov) ? day : addDays(day, -1);
}

/** The template the point link is built from (as in `pointErddapUrl`): the time-series one, else the subset one. */
function pointTemplate(cfg: LayerConfig): { query: string; id: string } | null {
  for (const tpl of [cfg.data?.timeseries, cfg.data?.erddapSubset]) {
    const parts = tpl ? splitErddap(tpl) : null;
    if (parts) return parts;
  }
  return null;
}

/**
 * The popup's check. When ERDDAP's copy of the layer's dataset ends before `date` (the point link would be a
 * 404), the newest date it has; null when the link is fine or nothing is known (no snapshot, dataset not in
 * it, no ERDDAP link), so the link stays as it is.
 */
export function pointErddapLag(
  cfg: LayerConfig,
  date: IsoDate,
  datasets: Record<string, ErddapCoverage> | null | undefined,
): IsoDate | null {
  const t = pointTemplate(cfg);
  const cov = t ? datasets?.[t.id] : undefined;
  if (!t || !cov || erddapAnswers(t.query, date, cov)) return null;
  const newest = erddapNewestDate(t.query, cov);
  return newest && newest < date ? newest : null;
}

/** The time-series tool's cap: the newest end date ERDDAP has for the layer's time-series dataset, or null when unknown. */
export function seriesErddapNewest(
  cfg: LayerConfig,
  datasets: Record<string, ErddapCoverage> | null | undefined,
): IsoDate | null {
  const parts = cfg.data?.timeseries ? splitErddap(cfg.data.timeseries) : null;
  const cov = parts ? datasets?.[parts.id] : undefined;
  return parts && cov ? erddapNewestDate(parts.query, cov) : null;
}

// ---------- the date window ----------

/**
 * The window the tool opens with: 15 days up to the selected date, never past the latest selectable
 * date. (The original computed "start date minus 10 days" up to the date; the portal's brief says 15.)
 */
export function defaultWindow(
  selected: IsoDate,
  latest: IsoDate,
  days: number = DEFAULT_WINDOW_DAYS,
): DateWindow {
  const end = selected < latest ? selected : latest;
  return { start: addDays(end, -days), end };
}

/**
 * The window a tool opens with. With a range end chosen in the date bar: selected date → that end
 * (capped at `latest`). Otherwise the default trailing window.
 */
export function initialWindow(selected: IsoDate, dateEnd: IsoDate | null, latest: IsoDate): DateWindow {
  if (dateEnd && dateEnd >= selected) {
    const start = selected < latest ? selected : latest;
    return { start, end: dateEnd < latest ? dateEnd : latest };
  }
  return defaultWindow(selected, latest);
}

/** Put a user-typed window in order and not past `latest`. `changed` says whether it was altered. */
export function clampWindow(w: DateWindow, latest: IsoDate): DateWindow & { changed: boolean } {
  let { start, end } = w;
  if (start > end) [start, end] = [end, start];
  if (end > latest) end = latest;
  if (start > end) start = end;
  return { start, end, changed: start !== w.start || end !== w.end };
}

// ---------- ERDDAP JSON ----------

export interface Series {
  /** UTC time stamps, as ERDDAP writes them ("2026-12-10T12:00:00Z"). */
  times: string[];
  /** One value per time; null where ERDDAP has no data (NaN). */
  values: (number | null)[];
  /** The variable name (the last column) and its unit. */
  name: string;
  units: string;
  /** Grid cell ERDDAP answered with (the nearest to the request), when the table has them. */
  lat?: number;
  lon?: number;
}

interface ErddapJson {
  table?: { columnNames?: unknown; columnUnits?: unknown; rows?: unknown };
}

/** Parse ERDDAP's `.json` table (`table.columnNames/columnUnits/rows`); throws on a different shape. */
export function parseErddapJson(text: string): Series {
  let doc: ErddapJson;
  try {
    doc = JSON.parse(text) as ErddapJson;
  } catch {
    throw new Error("The response is not JSON.");
  }
  const t = doc.table;
  const names = Array.isArray(t?.columnNames) ? (t.columnNames as string[]) : null;
  const rows = Array.isArray(t?.rows) ? (t.rows as unknown[][]) : null;
  if (!names || !rows || names.length < 2) throw new Error("The response is not an ERDDAP table.");
  const units = Array.isArray(t?.columnUnits) ? (t.columnUnits as (string | null)[]) : [];
  const last = names.length - 1;
  const lat = names.indexOf("latitude");
  const lon = names.indexOf("longitude");
  const first = rows[0];
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const out: Series = {
    times: rows.map((r) => String(r[0])),
    values: rows.map((r) => num(r[last])),
    name: String(names[last]),
    units: String(units[last] ?? ""),
  };
  if (first && lat >= 0 && typeof first[lat] === "number") out.lat = first[lat];
  if (first && lon >= 0 && typeof first[lon] === "number") out.lon = first[lon];
  return out;
}
