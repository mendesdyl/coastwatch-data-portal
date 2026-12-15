// Level-1/2 spatial search: builds the cwn_L2.cgi request, validates the date range and turns the
// CGI's HTML fragment into typed results. Nothing here touches the network or OpenLayers; the fragment
// is parsed with DOMParser (never inserted into the page) and only https: URLs and text are kept.
import type { IsoDate, L2Product, L2SearchConfig, L2Spacecraft } from "../core/types";
import { addDays, isIsoDate } from "../core/dates";

// ---------- shapes ----------

export type L2Shape =
  | { type: "point"; lon: number; lat: number }
  | { type: "polygon"; /** Closed ring of [lon, lat]. */ ring: [number, number][] };

/** Longitude brought into [-180, 180]. */
export function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export function validLonLat(lon: number, lat: number): boolean {
  return Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 360 && Math.abs(lat) <= 90;
}

/** A rectangle ring (closed) from [west, south, east, north]. */
export function ringFromExtent(e: [number, number, number, number]): [number, number][] {
  const [w, s, ea, n] = e;
  return [
    [w, s],
    [ea, s],
    [ea, n],
    [w, n],
    [w, s],
  ];
}

/** Close the ring (repeat the first vertex) if it isn't. */
export function closeRing(ring: [number, number][]): [number, number][] {
  const a = ring[0];
  const b = ring[ring.length - 1];
  if (!a || !b || (a[0] === b[0] && a[1] === b[1])) return ring;
  return [...ring, a];
}

/** Human summary of a shape for the panel ("Point 40.200 N, 70.512 W", "Polygon, 4 corners, …"). */
export function describeShape(s: L2Shape | null): string {
  if (!s) return "No search area yet.";
  const ns = (lat: number) => `${Math.abs(lat).toFixed(3)}° ${lat < 0 ? "S" : "N"}`;
  const ew = (lon: number) => `${Math.abs(lon).toFixed(3)}° ${lon < 0 ? "W" : "E"}`;
  if (s.type === "point") return `Point at ${ns(s.lat)}, ${ew(s.lon)}`;
  const lons = s.ring.map((p) => p[0]);
  const lats = s.ring.map((p) => p[1]);
  return `Polygon, ${s.ring.length - 1} corners, ${ew(Math.min(...lons))} to ${ew(Math.max(...lons))}, ${ns(Math.min(...lats))} to ${ns(Math.max(...lats))}`;
}

// ---------- request ----------

export interface L2Query {
  shape: L2Shape;
  product: L2Product;
  from: IsoDate;
  to: IsoDate;
  /** Always 0 in practice: the CGI returns every match and ignores it (checked live). */
  offset?: number;
}

/**
 * The cwn_L2.cgi URL, character for character what the original portal requests (shape with 3
 * decimals, polygon vertices as `lon+lat` joined by commas, `region` before `sensor`).
 * The portal's own string has a literal space in POINT(x y); fetch and window.open encode it.
 */
export function buildSearchUrl(cgi: string, q: L2Query): string {
  const s = q.shape;
  let shape: string;
  if (s.type === "point") shape = `POINT(${s.lon.toFixed(3)} ${s.lat.toFixed(3)})`;
  else
    shape = `POLYGON((${closeRing(s.ring)
      .map(([x, y]) => `${x.toFixed(3)}+${y.toFixed(3)}`)
      .join(",")}))`;
  const p = q.product;
  const region = p.region ? `&region=${p.region}` : "";
  return (
    `${cgi}?shape=${shape}&offset=${q.offset ?? 0}${region}` +
    `&sensor=${p.sensor}&satellite=${p.satellite}&product=${p.product}` +
    `&from_date=${q.from}&to_date=${q.to}`
  );
}

export function buildFootprintUrl(cgi: string, dataId: string): string {
  return `${cgi}?dataid=${encodeURIComponent(dataId)}`;
}

// ---------- options ----------

export function findSpacecraft(cfg: L2SearchConfig, id: string): L2Spacecraft | undefined {
  return cfg.spacecraft.find((s) => s.id === id);
}

/** The product with this id on this spacecraft, else the spacecraft's first (the original auto-selects it). */
export function pickProduct(sc: L2Spacecraft, productId?: string): L2Product {
  return sc.products.find((p) => p.id === productId) ?? (sc.products[0] as L2Product);
}

// ---------- dates ----------

export interface DateRange {
  from: IsoDate;
  to: IsoDate;
}

/**
 * Keep a From/To pair valid: both real dates, neither after `latest`, To not before From.
 * `edited` says which side the user just changed, so the other side gives way: moving From past To
 * drags To along; moving To before From stops at From. Unparseable input falls back to `fallback`.
 */
export function normalizeRange(
  next: { from: string; to: string },
  latest: IsoDate,
  edited: "from" | "to" | null = null,
  fallback: IsoDate = latest,
): DateRange {
  const ok = (d: string): IsoDate =>
    isIsoDate(d) ? (d > latest ? latest : d) : fallback > latest ? latest : fallback;
  let from = ok(next.from);
  let to = ok(next.to);
  if (to < from) {
    if (edited === null) from = to;
    else to = from;
  }
  return { from, to };
}

/** A range covering `days` days ending at `end` (for quick presets). */
export function lastDays(end: IsoDate, days: number): DateRange {
  return { from: addDays(end, -(days - 1)), to: end };
}

// ---------- results ----------

export interface L2Link {
  label: string;
  url: string;
}

export interface L2Result {
  /** The CGI's data id, used for the footprint. */
  dataId: string;
  /** "2026-12-01 (335) 16:39:57" as the CGI prints it, UTC. */
  when: string;
  date: IsoDate | null;
  time: string | null;
  satellite: string;
  thumbnail: string | null;
  png: string | null;
  netcdf: string | null;
  /** Other download links (e.g. a GeoTIFF for Sentinel-2). */
  other: L2Link[];
}

export interface L2Parsed {
  results: L2Result[];
  /** The CGI said nothing matched (or returned no result blocks). */
  empty: boolean;
}

/** Only absolute https: URLs survive; the CGI sometimes doubles a slash, which is harmless. */
export function httpsUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

const WHEN = /(\d{4}-\d{2}-\d{2})\s*\((\d{1,3})\)\s*(\d{2}:\d{2}:\d{2})/;
const DRAW_KML = /drawKML\(\s*['"]?(\d+)['"]?\s*\)/;

/**
 * Parse the HTML fragment from cwn_L2.cgi. Each `div.returns` is one granule. Text and URLs are
 * copied out; the fragment's markup, `onclick` attributes and scripts are never used or inserted.
 */
export function parseResultsHtml(html: string): L2Parsed {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const results: L2Result[] = [];
  for (const block of Array.from(doc.querySelectorAll("div.returns"))) {
    const dataId = DRAW_KML.exec(
      Array.from(block.querySelectorAll("a"))
        .map((a) => a.getAttribute("onclick") ?? "")
        .join(" "),
    )?.[1];
    if (!dataId) continue;
    const text = block.textContent ?? "";
    const w = WHEN.exec(text);
    let png: string | null = null;
    let netcdf: string | null = null;
    const other: L2Link[] = [];
    for (const a of Array.from(block.querySelectorAll("a[href]"))) {
      const label = (a.textContent ?? "").trim();
      const url = httpsUrl(a.getAttribute("href"));
      if (!url || !label || /show spatial extent/i.test(label)) continue;
      if (/^png$/i.test(label)) png ??= url;
      else if (/^netcdf$/i.test(label)) netcdf ??= url;
      else other.push({ label: label.slice(0, 40), url });
    }
    // The NetCDF URL is also printed in a hidden span (the FTP list's source).
    netcdf ??= httpsUrl(block.querySelector("span.hide")?.textContent);
    const thumbnail = httpsUrl(block.querySelector("a img")?.getAttribute("src"));
    // The spacecraft name is the text node between the thumbnail link and the PNG link.
    const satellite =
      Array.from(block.childNodes)
        .filter((n) => n.nodeType === 3)
        .map((n) => (n.textContent ?? "").trim())
        .find((t) => t && !WHEN.test(t) && t !== "--") ?? "";
    results.push({
      dataId,
      when: w ? `${w[1]} (${w[2]}) ${w[3]}` : "",
      date: w?.[1] && isIsoDate(w[1]) ? w[1] : null,
      time: w?.[3] ?? null,
      satellite,
      thumbnail,
      png,
      netcdf,
      other,
    });
  }
  return { results, empty: results.length === 0 };
}

/** One NetCDF URL per line, de-duplicated, in result order: the original's "FTP List". */
export function netcdfList(results: readonly L2Result[]): string {
  const urls = results.map((r) => r.netcdf).filter((u): u is string => Boolean(u));
  return [...new Set(urls)].join("\n") + (urls.length ? "\n" : "");
}

/** A shell script that fetches each NetCDF with wget. URLs are single-quoted. */
export function wgetList(results: readonly L2Result[]): string {
  const urls = netcdfList(results).split("\n").filter(Boolean);
  return `#!/bin/sh\n${urls.map((u) => `wget -c '${u.replace(/'/g, "%27")}'`).join("\n")}\n`;
}

export function pageSlice<T>(items: readonly T[], page: number, size: number): T[] {
  return items.slice(page * size, page * size + size);
}

export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}

// ---------- footprint ----------

/** Rings of lon/lat from the KML the CGI returns (`<coordinates>` of each Polygon/LinearRing). */
export function parseFootprintKml(kml: string): [number, number][][] {
  const rings: [number, number][][] = [];
  for (const m of kml.matchAll(/<coordinates>([^<]*)<\/coordinates>/g)) {
    const ring: [number, number][] = [];
    for (const tok of (m[1] ?? "").trim().split(/\s+/)) {
      const [x, y] = tok.split(",").map(Number);
      if (x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y)) ring.push([x, y]);
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}
