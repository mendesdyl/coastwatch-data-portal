// Pure logic of the Toolkit: class-break lookup, templates, series shaping, linear regression and the
// Esri polyline format of estuary/pond extents. No DOM, no OpenLayers.
import type { LonLat, PointClass, PointClasses, ToolkitGraph, ToolkitSeries } from "../core/types";

/** The class a value falls in: the first break whose `max` it does not exceed (the last has no max). */
export function classFor(value: number | null | undefined, classes: PointClasses): PointClass | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  for (const b of classes.breaks) if (b.max === undefined || value <= b.max) return b;
  return classes.breaks.at(-1) ?? null;
}

/** Colour of a record's class, or the `missing` colour (null when neither applies). */
export function colorFor(value: unknown, classes: PointClasses): string | null {
  const v = typeof value === "number" ? value : null;
  return classFor(v, classes)?.color ?? classes.missing?.color ?? null;
}

/** Legend text of one class: "0.5 to 1.1 m", "under 0.5 m", "over 3 m". */
export function classRange(b: PointClass, unit = ""): string {
  const u = unit ? ` ${unit}` : "";
  if (b.min !== undefined && b.max !== undefined)
    return b.min === 0 ? `up to ${b.max}${u}` : `${b.min} to ${b.max}${u}`;
  if (b.max !== undefined) return `up to ${b.max}${u}`;
  if (b.min !== undefined) return `over ${b.min}${u}`;
  return "";
}

/** Fill `{field}` placeholders from a record; unknown fields become empty text. */
export function fillTemplate(tpl: string, record: Record<string, unknown>): string {
  return tpl.replace(/\{(\w+)\}/g, (_m, k: string) => {
    const v = record[k];
    return v === undefined || v === null ? "" : String(v);
  });
}

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// ---------- series ----------

/** public/snapshots/<series file>. Rows are `[year, ...values]` (annual) or `[year, month, ...values]`. */
export interface SeriesSnapshot {
  generated: string;
  origin?: string;
  unit?: string;
  columns: { annual: string[]; monthly: string[] };
  series: Record<string, { annual: (number | null)[][]; monthly: (number | null)[][] }>;
}

export interface GraphData {
  /** ISO timestamps (annual rows: 1 July, monthly rows: the 15th), as the original's date_fmt. */
  times: string[];
  values: (number | null)[];
  /** Standard deviation per row when the series has an error column, else empty. */
  errors: (number | null)[];
  /** Decimal year of each row, for the regression. */
  years: number[];
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The rows a graph draws from one id's series, as chart-ready arrays. Empty when the id has no data. */
export function graphData(
  snap: SeriesSnapshot,
  id: string,
  graph: ToolkitGraph,
  series: Pick<ToolkitSeries, "valueColumn" | "errorColumn">,
  month?: number,
): GraphData {
  const out: GraphData = { times: [], values: [], errors: [], years: [] };
  const entry = snap.series[id];
  if (!entry) return out;
  const cols = snap.columns[graph.rows];
  const vi = cols.indexOf(series.valueColumn);
  const ei = series.errorColumn ? cols.indexOf(series.errorColumn) : -1;
  if (vi < 0) return out;
  const mi = cols.indexOf("month");
  for (const row of entry[graph.rows]) {
    const year = row[0] as number;
    const m = mi >= 0 ? (row[mi] as number) : 7;
    if (graph.pickMonth && month !== undefined && m !== month) continue;
    const day = graph.rows === "annual" ? 1 : 15;
    out.times.push(`${year}-${pad(m)}-${pad(day)}T12:00:00Z`);
    out.values.push(row[vi] ?? null);
    out.errors.push(ei >= 0 ? (row[ei] ?? null) : null);
    out.years.push(year + (m - 1 + (day - 1) / 30) / 12);
  }
  return out;
}

// ---------- regression ----------

export interface Regression {
  slope: number;
  intercept: number;
  /** Coefficient of determination, 0 to 1. */
  r2: number;
  n: number;
}

/** Ordinary least squares over the points with a numeric y. Null with fewer than 3 points or no spread in x. */
export function linearRegression(xs: number[], ys: (number | null)[]): Regression | null {
  let n = 0;
  let sx = 0;
  let sy = 0;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  xs.forEach((x, i) => {
    const y = ys[i];
    if (typeof y !== "number" || !Number.isFinite(y)) return;
    n++;
    sx += x;
    sy += y;
    sxy += x * y;
    sxx += x * x;
    syy += y * y;
  });
  if (n < 3) return null;
  const dx = sxx - (sx * sx) / n;
  if (dx === 0) return null;
  const slope = (sxy - (sx * sy) / n) / dx;
  const intercept = (sy - slope * sx) / n;
  const dy = syy - (sy * sy) / n;
  const r2 = dy === 0 ? 0 : (sxy - (sx * sy) / n) ** 2 / (dx * dy);
  return { slope, intercept, r2, n };
}

/** "+0.21 °C per decade (R² 0.43, 17 points)" */
export function trendText(r: Regression, unit = ""): string {
  const per = r.slope * 10;
  const sign = per >= 0 ? "+" : "-";
  const u = unit ? ` ${unit}` : "";
  return `${sign}${Math.abs(per).toFixed(2)}${u} per decade (R² ${r.r2.toFixed(2)}, ${r.n} points)`;
}

/** Calendar year (decimal) to an ISO timestamp, for placing the trend line on the chart's time axis. */
export function yearToIso(year: number): string {
  const y = Math.floor(year);
  const start = Date.UTC(y, 0, 1);
  const end = Date.UTC(y + 1, 0, 1);
  return new Date(start + (year - y) * (end - start)).toISOString();
}

// ---------- extents ----------

/** Esri polyline JSON ({paths: [[[lon, lat], ...], ...]}) as lon/lat rings. Anything else gives []. */
export function parsePaths(json: unknown): LonLat[][] {
  const paths = (json as { paths?: unknown } | null)?.paths;
  if (!Array.isArray(paths)) return [];
  return paths
    .filter((p): p is unknown[] => Array.isArray(p))
    .map((p) =>
      p.flatMap((pt) =>
        Array.isArray(pt) && typeof pt[0] === "number" && typeof pt[1] === "number"
          ? [[pt[0], pt[1]] as LonLat]
          : [],
      ),
    )
    .filter((p) => p.length >= 2);
}
