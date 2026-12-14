// UTC calendar helpers shared by the store, URL codec and date bar. All dates are UTC.
import type { IsoDate, IsoTime } from "./types";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isIsoDate(s: string): s is IsoDate {
  if (!ISO_DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
}

export function isIsoTime(s: string): s is IsoTime {
  return ISO_TIME.test(s);
}

export function toIsoDate(d: Date): IsoDate {
  return d.toISOString().slice(0, 10);
}

export function parseIsoDate(s: IsoDate, time: IsoTime | null = null): Date {
  return new Date(`${s}T${time ?? "00:00"}:00Z`);
}

export function addDays(s: IsoDate, n: number): IsoDate {
  const d = parseIsoDate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return toIsoDate(d);
}

export function addMonths(s: IsoDate, n: number): IsoDate {
  const d = parseIsoDate(s);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return toIsoDate(d);
}

export function todayUtc(now: Date = new Date()): IsoDate {
  return toIsoDate(now);
}

/** "YYYYMMDD" (legacy portal format) → IsoDate, or null when invalid. */
export function fromCompact(s: string): IsoDate | null {
  if (!/^\d{8}$/.test(s)) return null;
  const iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  return isIsoDate(iso) ? iso : null;
}

/** Shift a date+time by minutes, returning the new pair. */
export function addMinutes(date: IsoDate, time: IsoTime, minutes: number): { date: IsoDate; time: IsoTime } {
  const d = parseIsoDate(date, time);
  d.setUTCMinutes(d.getUTCMinutes() + minutes);
  return { date: toIsoDate(d), time: d.toISOString().slice(11, 16) };
}
