// Time engine: turns a layer's TimeTemplate plus a date into the dated part of its request.
// A port of the original portal's createFilename() (cwmapping3_4326.min.js), switched on the time
// code that ends each portal dataset id. Behaviour matches the original except for its documented
// bugs (see src/time/CLAUDE.md and engine.test.ts). Pure: calendar maths only, all in UTC.
import type { IsoDate, IsoTime, TimeTemplate } from "../core/types";

export interface DatedPart {
  /** Path appended to the source base, e.g. "2026/20261210000000-OSPO-...nc". */
  path: string;
  /** Extra request parameters (aggregations use TIME=...). */
  params: Record<string, string>;
}

export interface CalendarParts {
  YYYY: string;
  MM: string;
  DD: string;
  /** Day of year, 3 digits. */
  JJJ: string;
  doy: number;
  hh: string;
  mm: string;
  year: number;
  month: number; // 1-12
  day: number;
}

const pad = (n: number, w: number) => String(n).padStart(w, "0");

export function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function dayOfYear(y: number, m: number, d: number): number {
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86_400_000) + 1;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** IsoDate for day-of-year `doy` of year `y`. */
export function dateFromDoy(y: number, doy: number): IsoDate {
  return new Date(Date.UTC(y, 0, doy)).toISOString().slice(0, 10);
}

export function parts(date: IsoDate, time: IsoTime | null = null): CalendarParts {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh = "00", mi = "00"] = (time ?? "00:00").split(":");
  const doy = dayOfYear(y, m, d);
  return {
    YYYY: String(y),
    MM: pad(m, 2),
    DD: pad(d, 2),
    JJJ: pad(doy, 3),
    doy,
    hh,
    mm: mi,
    year: y,
    month: m,
    day: d,
  };
}

/** Replace the first occurrence of each token, in order, like the original's chained .replace(). */
function sub(s: string, pairs: [string, string][]): string {
  let out = s;
  for (const [token, value] of pairs) out = out.replace(token, value);
  return out;
}

/** Start day-of-year of the 7-day bin containing `doy` (bins start on days 1, 8, 15, …). */
export function weekStart(doy: number): number {
  return Math.floor((doy - 1) / 7) * 7 + 1;
}

/** Start day-of-year of the 8-day NASA bin containing `doy` (1, 9, 17, …). */
export function nasaWeekStart(doy: number): number {
  return Math.floor((doy - 1) / 8) * 8 + 1;
}

/** "YYYYsss_YYYYeee_X7": the 7-day composite span, X = merge type (last char of the format). */
export function sWeek(p: CalendarParts, format: string): string {
  const start = weekStart(p.doy);
  const merge = format.slice(-1);
  return `${p.YYYY}${pad(start, 3)}_${p.YYYY}${pad(start + 6, 3)}_${merge}7`;
}

/**
 * "YYYYsss_YYYYeee_Xnn": the month composite span; nn is the month's length. (The portal always
 * wrote 28 for February; the server's leap-year files say F29, verified 2024-02.)
 */
export function sMonth(p: CalendarParts, format: string): string {
  const days = daysInMonth(p.year, p.month);
  const start = dayOfYear(p.year, p.month, 1);
  const merge = format.slice(-1);
  return `${p.YYYY}${pad(start, 3)}_${p.YYYY}${pad(start + days - 1, 3)}_${merge}${days}`;
}

/** "YYYYsss": start day of the month (monthly East Coast MUR files). */
export function ecnMonth(p: CalendarParts): string {
  return `${p.YYYY}${pad(dayOfYear(p.year, p.month, 1), 3)}`;
}

const noon = (d: IsoDate) => `${d}T12:00:00Z`;

/**
 * Dated request part for a template, or null when the layer isn't file-per-date
 * (z: ArcGIS time param; f: high-res sectors resolved from snapshots).
 */
export function buildDatedPart(
  t: TimeTemplate,
  date: IsoDate,
  time: IsoTime | null = null,
): DatedPart | null {
  const p = parts(date, time);
  const dir = t.dir ?? "";
  const fmt = t.file ?? "";
  const base = t.fileBase ?? "";
  const tag = (bf: string, times = 1) => {
    let name = base;
    for (let i = 0; i < times; i++) name = name.replace("<fbftag>", bf);
    return name;
  };
  const path = (d: string, name: string): DatedPart => ({ path: d + name, params: {} });

  switch (t.code) {
    case "d": {
      const d = sub(dir, [
        ["YYYY", p.YYYY],
        ["YYYY", p.YYYY],
        ["JJJ", p.JJJ],
        ["MM", p.MM],
        ["MM", p.MM],
        ["DD", p.DD],
      ]);
      let bf = sub(fmt, [
        ["YYYY", p.YYYY],
        ["JJJ", p.JJJ],
        ["MM", p.MM],
        ["DD", p.DD],
      ]);
      if (/[DFA]/.test(bf)) bf += "1";
      return path(d, tag(bf));
    }
    case "t": {
      const d = sub(dir, [
        ["YYYY", p.YYYY],
        ["JJJ", p.JJJ],
      ]);
      let bf = sub(fmt, [
        ["YYYY", p.YYYY],
        ["JJJ", p.JJJ],
        ["MM", p.MM],
        ["DD", p.DD],
        ["HH", p.hh],
        ["mm", p.mm],
      ]);
      if (/[DF]/.test(bf)) bf += "1";
      return path(d, tag(bf));
    }
    case "h": {
      const d = sub(dir, [
        ["YYYY", p.YYYY],
        ["JJJ", p.JJJ],
      ]);
      let bf = sub(fmt, [
        ["YYYY", p.YYYY],
        ["JJJ", p.JJJ],
        ["MM", p.MM],
        ["DD", p.DD],
        ["HH", p.hh],
      ]);
      if (/[DF]/.test(bf)) bf += "1";
      return path(d, tag(bf));
    }
    case "p": {
      const d = sub(dir, [["YYYY", p.YYYY]]);
      let bf = sub(fmt, [
        ["YYYY", p.YYYY],
        ["YYYY", p.YYYY],
        ["JJJ", p.JJJ],
        ["JJJ", p.JJJ],
      ]);
      if (/[DF]/.test(bf)) bf += "1";
      return path(d, tag(bf));
    }
    case "e": {
      const d = sub(dir, [["YYYY", p.YYYY]]);
      const bf = sub(fmt, [
        ["YYYY", p.YYYY],
        ["YYYY", p.YYYY],
        ["JJJ", p.JJJ],
        ["JJJ", p.JJJ],
      ]);
      return path(d, tag(bf, 2));
    }
    case "g": {
      const d = sub(dir, [["YYYY", p.YYYY]]);
      return path(
        d,
        tag(
          sub(fmt, [
            ["YYYY", p.YYYY],
            ["MM", p.MM],
            ["DD", p.DD],
          ]),
        ),
      );
    }
    case "b": {
      const d = sub(dir, [
        ["YYYY", p.YYYY],
        ["JJJ", p.JJJ],
      ]);
      return path(
        d,
        tag(
          sub(fmt, [
            ["YYYY", p.YYYY],
            ["MM", p.MM],
            ["DD", p.DD],
          ]),
          2,
        ),
      );
    }
    case "c": {
      // Two-day file: this date and the next (lower-case tokens are the next day).
      const n = parts(dateFromDoy(p.year, p.doy + 1));
      const d = sub(dir, [
        ["YYYY", p.YYYY],
        ["JJJ", p.JJJ],
      ]);
      const bf = sub(fmt, [
        ["YYYY", p.YYYY],
        ["MM", p.MM],
        ["DD", p.DD],
        ["yyyy", n.YYYY],
        ["mm", n.MM],
        ["dd", n.DD],
      ]);
      return path(d, base.replace("<fbftag><fbftag+1>", bf));
    }
    case "x": {
      const d = sub(dir, [["YYYY", p.YYYY]]);
      let bf = sub(fmt, [
        ["YYYY", p.YYYY],
        ["JJJ", p.JJJ],
        ["YYYY", p.YYYY],
        ["JJJ", pad(p.doy + 6, 3)],
      ]);
      if (/[DF]/.test(bf)) bf += "7";
      return path(d, tag(bf));
    }
    case "v":
      return path(
        dir,
        tag(
          sub(fmt, [
            ["YYYY", p.YYYY],
            ["JJJ", "001"],
          ]),
        ),
      );
    case "u":
      return path(
        dir,
        tag(
          sub(fmt, [
            ["YYYY", p.YYYY],
            ["JJJ", p.JJJ],
          ]),
        ),
      );
    case "w":
      return path(dir, tag(sWeek(p, fmt)));
    case "m":
      return path(dir, tag(sMonth(p, fmt)));
    case "o":
      return path(dir, tag(ecnMonth(p)));
    case "T": {
      // One file with every date, a daily grid at noon or, for a sub-daily product, one per slot.
      const slot = time && t.step?.startsWith("PT") ? `${date}T${time}:00Z` : noon(date);
      return { path: dir + base, params: { TIME: slot } };
    }
    case "N":
      return { path: dir + base, params: { TIME: noon(dateFromDoy(p.year, nasaWeekStart(p.doy))) } };
    case "S":
      return { path: dir + base, params: { TIME: noon(`${p.YYYY}-${p.MM}-15`) } };
    case "y":
      return path(dir, "");
    default:
      // z (ArcGIS time parameter) and f (high-res sectors) are not file-per-date.
      return null;
  }
}

/** Epoch milliseconds at 00:00 UTC (or the given hour), as ArcGIS `time=` expects (portal millify). */
export function millis(date: IsoDate, hour = 0): number {
  const p = parts(date);
  return Date.UTC(p.year, p.month - 1, p.day, hour);
}
