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

/** Earliest date searched; no layer of the portal starts before the satellite SST record (1981). */
export const START_FLOOR = "1980-01-01";

/** Catalog directories one start lookup may touch before it gives up (a normal one needs 3 to 6). */
export const MAX_START_LISTINGS = 40;

/**
 * First available date of a file-per-date THREDDS layer, found oldest-first with as few requests as
 * possible: the folder lists of the catalogs on the way down (`2014/` → `001/`) say which days have a
 * directory, so only the first directory that does is listed for files. For layouts with one directory per
 * year (or none) the year's listing is read once and the days are checked locally.
 * @param {{ source: { base: string, time: object } }} layer a thredds-wms layer
 * @param {string} latest YYYY-MM-DD the layer's newest date (upper bound of the search)
 * @param {(url: string) => Promise<{ files: Set<string>, folders: Set<string> } | null>} listing
 *   files and sub-folder names of a catalog, null if it doesn't exist
 * @returns {Promise<{ start: string, startTime?: string } | null | "unsupported">}
 */
export async function findEarliest(layer, latest, listing) {
  const r = await scanEdge(layer, latest, listing, "oldest");
  return r && r !== "unsupported" ? { start: r.date, ...(r.time ? { startTime: r.time } : {}) } : r;
}

/**
 * Newest available date of a layer with no look-back window, for ended products whose last file is older
 * than `windowDays`. Same catalog walk as `findEarliest`, newest-first, so it costs a few requests too.
 * @param {string} today YYYY-MM-DD, the upper bound of the search
 * @returns {Promise<{ latest: string, latestTime?: string } | null | "unsupported">}
 */
export async function findLatestUnbounded(layer, today, listing) {
  const r = await scanEdge(layer, today, listing, "newest");
  return r && r !== "unsupported" ? { latest: r.date, ...(r.time ? { latestTime: r.time } : {}) } : r;
}

/** Shared walk: the first dated file from one end of the catalog, `limit` being the newest date to consider. */
async function scanEdge(layer, limit, listing, end) {
  const t = layer.source.time;
  const times = end === "oldest" ? dayTimes(t.step).reverse() : dayTimes(t.step); // slots in search order
  const touched = new Set();
  let exhausted = false;
  const list = (url) => {
    touched.add(url);
    if (touched.size > MAX_START_LISTINGS) exhausted = true;
    return listing(url);
  };
  const rootUrl = catalogUrl(layer.source.base, "");
  if (!rootUrl) return "unsupported";
  const root = await list(rootUrl);
  if (!root) return null;
  let floor = START_FLOOR;
  let ceil = limit;
  if (root.folders.size > 0 && [...root.folders].every((f) => /^\d{4}$/.test(f))) {
    const years = [...root.folders].sort();
    if (`${years[0]}-01-01` > floor) floor = `${years[0]}-01-01`;
    if (`${years.at(-1)}-12-31` < ceil) ceil = `${years.at(-1)}-12-31`;
  }
  /** directory prefix → whether it exists (parent folder lists first; the directory's own listing as a fallback) */
  const exists = new Map();
  async function dirExists(segs) {
    const prefix = segs.join("/") + (segs.length ? "/" : "");
    if (exists.has(prefix)) return exists.get(prefix);
    let ok;
    if (segs.length === 0) ok = root !== null;
    else if (!(await dirExists(segs.slice(0, -1)))) ok = false;
    else {
      const parentUrl = catalogUrl(
        layer.source.base,
        segs.slice(0, -1).join("/") + (segs.length > 1 ? "/" : ""),
      );
      const parent = await list(parentUrl);
      // A parent that names its sub-folders is authoritative, and an empty one has no children at all (some
      // products keep empty year folders); one that only lists files (inline datasets) is checked directly.
      if (!parent || (parent.folders.size === 0 && parent.files.size === 0)) ok = false;
      else if (parent.folders.size > 0) ok = parent.folders.has(segs.at(-1));
      else ok = (await list(catalogUrl(layer.source.base, prefix))) !== null;
    }
    exists.set(prefix, ok);
    return ok;
  }
  const desc = end === "newest";
  for (
    let date = desc ? ceil : floor;
    (desc ? date >= floor : date <= ceil) && !exhausted;
    date = addDays(date, desc ? -1 : 1)
  ) {
    const first = buildDatedPart(t, date, times[0]);
    if (!first || "TIME" in first.params) return "unsupported";
    const dir = first.path.replace(/\?$/, "");
    const cut = dir.lastIndexOf("/") + 1;
    const segs = dir.slice(0, cut).split("/").filter(Boolean);
    if (!(await dirExists(segs))) continue;
    const here = await list(catalogUrl(layer.source.base, dir.slice(0, cut)));
    if (!here) continue;
    for (const time of times) {
      const dated = buildDatedPart(t, date, time);
      const path = dated.path.replace(/\?$/, "");
      if (here.files.has(path.slice(path.lastIndexOf("/") + 1))) {
        return { date, time };
      }
    }
  }
  return null;
}
