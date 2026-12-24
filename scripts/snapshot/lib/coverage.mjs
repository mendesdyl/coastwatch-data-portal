// First and last day each service has for a data set, read from what the service itself publishes.
// Pure: addresses to ask and parsers for the answers; no network, no file access.
import { addDays, addMonths } from "../../../src/core/dates.ts";
import { gibsLayer, sourceKey } from "../../../src/core/sourceKey.ts";

const DAY = /^\d{4}-\d{2}-\d{2}/;
const day = (s) => DAY.exec(s ?? "")?.[0] ?? null;

/** A monthly or yearly file dated on the 1st covers its whole month or year. */
export function lastDayOf(date, step) {
  if (step === "P1M") return addDays(addMonths(`${date.slice(0, 7)}-01`, 1), -1);
  if (step === "P1Y") return `${date.slice(0, 4)}-12-31`;
  return date;
}

/** "a/b/P1D,c/d/P1D" or "a,b,c" → first and last day; null when it holds no dates. */
export function parseTimeDomain(text) {
  const parts = (text ?? "").trim().split(",").filter(Boolean);
  const start = day(parts[0]);
  const last = parts.at(-1)?.split("/") ?? [];
  const end = day(last.length > 1 ? last[1] : last[0]);
  return start && end ? { start, end } : null;
}

export const parseGibsDomains = (xml) =>
  parseTimeDomain(/<ows:Identifier>time<\/ows:Identifier>\s*<Domain>([^<]*)</.exec(xml)?.[1]);

/**
 * Copernicus Marine lists every variable of the data set with the same time axis: the first will do. Its
 * <Value>s are one "start/end/step" for a daily set, several when days are missing, or one per month.
 */
export function parseWmtsTime(xml) {
  const time = /<ows:Identifier>time<\/ows:Identifier>[\s\S]*?<\/Dimension>/.exec(xml)?.[0] ?? "";
  return parseTimeDomain([...time.matchAll(/<Value>([^<]*)<\/Value>/g)].map((m) => m[1]).join(","));
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Times of one layer in a THREDDS WMS capabilities document: "a,b,c" or "a/b/PT3H". */
export function parseWmsTime(xml, layer) {
  const from = xml.search(new RegExp(`<Name>${escapeRegExp(layer)}</Name>`));
  if (from < 0) return null;
  const own = xml.slice(from, xml.indexOf("</Layer>", from));
  return parseTimeDomain(/<Dimension name="time"[^>]*>([^<]*)</.exec(own)?.[1]?.replace(/\s+/g, ""));
}

export function parseArcgisTime(json) {
  const extent = JSON.parse(json)?.timeInfo?.timeExtent;
  if (!Array.isArray(extent) || !extent.every(Number.isFinite)) return null;
  const [start, end] = extent.map((ms) => new Date(ms).toISOString().slice(0, 10));
  return start && end ? { start, end } : null;
}

/** `datasetID,minTime,maxTime` table with one data row. */
export function parseErddapTimes(csv) {
  const [head, , row] = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (head?.trim() !== "datasetID,minTime,maxTime") return null;
  const [, min, max] = (row ?? "").split(",");
  const [start, end] = [day(min), day(max)];
  return start && end ? { start, end } : null;
}

/** `<dataset>.csvp?time` of a daily grid: first and last day, and the days missing in between. */
export function parseErddapDays(csv) {
  const days = [...new Set(csv.split(/\r?\n/).map(day).filter(Boolean))].sort();
  if (!days.length) return null;
  const gaps = [];
  days.forEach((d, i) => {
    const [a, b] = [i ? addDays(days[i - 1], 1) : d, addDays(d, -1)];
    if (a <= b) gaps.push(a === b ? a : `${a}/${b}`);
  });
  return { start: days[0], end: days.at(-1), ...(gaps.length ? { gaps } : {}) };
}

/** What to ask for a source's dates and how to read the answer; null when its service publishes none. */
export function coverageRequest(source) {
  if (!sourceKey(source)) return null;
  if (source.type === "cmems-wmts") {
    return {
      url: `${source.url}/${sourceKey(source)}?service=WMTS&request=GetCapabilities`,
      parse: parseWmtsTime,
    };
  }
  if (source.type === "thredds-wms") {
    return {
      url: `${sourceKey(source)}?service=WMS&version=1.3.0&request=GetCapabilities`,
      parse: (xml) => parseWmsTime(xml, source.layer),
    };
  }
  // ERDDAP draws the nearest day when one is missing, so a picture we cannot read needs the list of days.
  if (source.type === "erddap-picture" && source.time.step === "P1D")
    return { url: `${source.base}.csvp?time`, parse: parseErddapDays };
  if (source.type === "erddap-image" || source.type === "erddap-picture") {
    const [root, id] = source.base.split("/griddap/");
    return {
      url: `${root}/tabledap/allDatasets.csv?datasetID,minTime,maxTime&datasetID=%22${encodeURIComponent(id)}%22`,
      parse: parseErddapTimes,
    };
  }
  if (source.type === "arcgis-image") return { url: `${sourceKey(source)}?f=json`, parse: parseArcgisTime };
  const g = gibsLayer(source.url);
  return { url: `${g.root}/1.0.0/${g.id}/default/${g.grid}/all/all.xml`, parse: parseGibsDomains };
}
