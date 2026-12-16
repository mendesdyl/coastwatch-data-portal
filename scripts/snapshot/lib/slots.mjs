// Sub-daily slot index (slots.json): which grid slots of a day have a file. Pure helpers; the source in
// sources/slots.mjs does the listing. Times are stored as "HHmm" joined by commas, e.g. "0000,0010,0020".
import { buildDatedPart } from "../../../src/time/engine.ts";
import { addDays } from "../../../src/core/dates.ts";
import { dayTimes } from "./latest.mjs";

/** ["10:20", "00:10", "00:10"] → "0010,1020" (sorted, de-duplicated; "" for none). */
export function encodeSlots(times) {
  return [...new Set(times)]
    .sort()
    .map((t) => t.replace(":", ""))
    .join(",");
}

/** "0010,1020" → ["00:10", "10:20"] (inverse of encodeSlots). */
export function decodeSlots(s) {
  return s ? s.split(",").map((t) => `${t.slice(0, 2)}:${t.slice(2)}`) : [];
}

/** The last `n` UTC days ending at `today`, oldest first. */
export function windowDates(today, n) {
  return Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));
}

/**
 * Slots of one day for a file-per-slot THREDDS layer: every grid time whose file name is in the day folder.
 * @param {object} layer thredds-wms layer
 * @param {string} date YYYY-MM-DD
 * @param {Set<string> | null} files names in the day folder (null: no folder, so no files)
 * @returns {string[]} "HH:MM", ascending
 */
export function slotsFromFiles(layer, date, files) {
  if (!files) return [];
  const out = [];
  for (const time of dayTimes(layer.source.time.step).reverse()) {
    const dated = buildDatedPart(layer.source.time, date, time);
    if (!dated) continue;
    const path = dated.path.replace(/\?$/, "");
    if (files.has(path.slice(path.lastIndexOf("/") + 1))) out.push(time);
  }
  return out;
}

/** Day folder of a layer's file for `date` as a relative catalog directory (`2026/349/`), or null. */
export function dayDir(layer, date) {
  const dated = buildDatedPart(layer.source.time, date, dayTimes(layer.source.time.step)[0]);
  if (!dated || "TIME" in dated.params) return null;
  const path = dated.path.replace(/\?$/, "");
  return path.slice(0, path.lastIndexOf("/") + 1);
}

/** Groups `{date, time}` slots (parseSlotListing, WMS time values) by date for the given days; absent days are []. */
export function groupSlots(slots, dates) {
  const byDate = Object.fromEntries(dates.map((d) => [d, []]));
  for (const s of slots) byDate[s.date]?.push(s.time);
  return byDate;
}

const MAX_WMS_VALUES = 200_000;

/**
 * Every value of a WMS time dimension as { date, time } (minute precision), expanding `start/end/PT10M`
 * ranges (PT..M / PT..H / P..D periods). Null when there is no time dimension.
 */
export function parseWmsTimeValues(xml) {
  const m = /<(?:Dimension|Extent)\b[^>]*\bname="time"[^>]*>([\s\S]*?)<\/(?:Dimension|Extent)>/i.exec(xml);
  if (!m) return null;
  const out = new Map();
  const add = (ms) => {
    const iso = new Date(ms).toISOString();
    out.set(iso.slice(0, 16), { date: iso.slice(0, 10), time: iso.slice(11, 16) });
  };
  for (const item of m[1]
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    const [a, b, period] = item.split("/");
    const start = Date.parse(a);
    if (Number.isNaN(start)) continue;
    const end = b ? Date.parse(b) : start;
    const p = period ? /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(period) : null;
    const stepMs = p ? (Number(p[1] ?? 0) * 1440 + Number(p[2] ?? 0) * 60 + Number(p[3] ?? 0)) * 60_000 : 0;
    if (!stepMs || end <= start) {
      add(start);
      if (b && end > start) add(end);
      continue;
    }
    for (let t = start, n = 0; t <= end && n < MAX_WMS_VALUES; t += stepMs, n++) add(t);
  }
  return [...out.values()].sort((x, y) => (`${x.date}T${x.time}` < `${y.date}T${y.time}` ? -1 : 1));
}
