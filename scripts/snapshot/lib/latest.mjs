// Latest available date of a file-per-date THREDDS layer. Pure: the time engine builds each candidate
// file path (newest date first) and `listDir(catalogUrl)` says which file names exist in that directory,
// so tests drive it with a stub and no network.
import { buildDatedPart } from "../../../src/time/engine.ts";
import { addDays } from "../../../src/core/dates.ts";

/**
 * How many days back to look, by the layer's native step. Several near-real-time products stop for weeks
 * or months, so the window is wide; `MAX_MISSING_DIRS` is what bounds the requests.
 */
export function windowDays(step) {
  if (step.startsWith("PT")) return 150;
  return { P1D: 1100, P7D: 1100, P8D: 1100, P1M: 1100, P1Y: 1500 }[step] ?? 1100;
}

/** Give up after this many consecutive catalog directories that don't exist (per-day directories of an idle product). */
export const MAX_MISSING_DIRS = 30;

/**
 * Sub-daily products keep one directory per day and several are idle for months (ACSPO NPP VIIRS stopped
 * 42 days ago), so they may skip more missing days than daily ones. Each day costs one request at most.
 */
export const maxMissingDirs = (step) => (step.startsWith("PT") ? 90 : MAX_MISSING_DIRS);

/** Times of day to try, newest first: PT10M → 23:50 … 00:00; PT1H → 23:00 … 00:00; otherwise just `null`. */
export function dayTimes(step) {
  const m = /^PT(\d+)([MH])$/.exec(step);
  if (!m) return [null];
  const minutes = Number(m[1]) * (m[2] === "H" ? 60 : 1);
  const out = [];
  for (let t = 24 * 60 - minutes; t >= 0; t -= minutes) {
    out.push(`${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`);
  }
  return out;
}

const WMS_PATH = /\/(thredds(?:-coastal)?)\/+wms\//;

/** `https://h/thredds/wms/X/` + `2026/` → `https://h/thredds/catalog/X/2026/catalog.xml`; null when not a THREDDS WMS URL. */
export function catalogUrl(wmsBase, relDir = "") {
  if (!WMS_PATH.test(wmsBase)) return null;
  const root = wmsBase.replace(WMS_PATH, "/$1/catalog/").replace(/\/?$/, "/");
  return `${root}${relDir}catalog.xml`;
}

/** True when the layer addresses an aggregation with TIME= instead of a file per date (T, N, S codes). */
export function isAggregation(layer, today) {
  const d = buildDatedPart(layer.source.time, today, null);
  return !!d && "TIME" in d.params;
}

/**
 * @param {{ source: { base: string, time: object } }} layer a thredds-wms layer
 * @param {string} today YYYY-MM-DD (UTC)
 * @param {(url: string) => Promise<Set<string> | null>} listDir file names in a catalog, null if it doesn't exist
 * @returns {Promise<{ latest: string, latestTime?: string } | null | "unsupported">}
 */
export async function findLatest(layer, today, listDir) {
  const t = layer.source.time;
  const times = dayTimes(t.step);
  const seen = new Set();
  const missing = new Set(); // distinct directories missing since the last one that existed
  for (let i = 0; i < windowDays(t.step); i++) {
    const date = addDays(today, -i);
    for (const time of times) {
      const dated = buildDatedPart(t, date, time);
      if (!dated || "TIME" in dated.params) return "unsupported";
      const path = dated.path.replace(/\?$/, "");
      if (seen.has(path)) continue;
      seen.add(path);
      const cut = path.lastIndexOf("/") + 1;
      const url = catalogUrl(layer.source.base, path.slice(0, cut));
      if (!url) return "unsupported";
      const names = await listDir(url);
      if (names) missing.clear();
      else if (missing.add(url).size >= maxMissingDirs(t.step)) return null;
      if (names?.has(path.slice(cut))) return { latest: date, ...(time ? { latestTime: time } : {}) };
    }
  }
  return null;
}
