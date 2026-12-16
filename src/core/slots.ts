// Pure helpers for the date bar's hour and minute selects: which times of a day have a file, what the
// selects offer, where a time lands when it has no file, and stepping from slot to slot. Times are
// "HH:MM" (UTC). An `available` list of `null` means "unknown": every grid slot stays selectable.
import { addDays, nowTimeUtc, todayUtc } from "./dates";
import { snapToStep, type Step } from "./steps";
import type { IsoDate, IsoTime } from "./types";

/** No time limit (any time of day compares below this). */
export const NO_LIMIT = "99:99";

export interface TimeOption {
  /** "07" for an hour, "20" for a minute. */
  value: string;
  disabled: boolean;
  /** Disabled because the day has no file there (as opposed to being later than now). */
  noData: boolean;
}

/**
 * Union of the layers' slots for one day, snapped to the shown grid, sorted, unique. Layers that
 * returned `null` (unknown) add nothing; when every layer is unknown the answer is `null`.
 */
export function unionSlots(lists: readonly (readonly IsoTime[] | null)[], grid: Step): IsoTime[] | null {
  const known = lists.filter((l): l is readonly IsoTime[] => l !== null);
  if (known.length === 0) return null;
  const out = new Set<IsoTime>();
  for (const l of known) for (const t of l) out.add(snapToStep(t, grid));
  return [...out].sort();
}

const has = (available: readonly IsoTime[] | null, t: IsoTime): boolean => available === null || available.includes(t);

/** The 24 hours: disabled when no grid slot of that hour exists (and is not past `limit`). */
export function hourOptions(
  gridSlots: readonly IsoTime[],
  available: readonly IsoTime[] | null,
  limit: IsoTime = NO_LIMIT,
): TimeOption[] {
  const hours = [...new Set(gridSlots.map((t) => t.slice(0, 2)))];
  return hours.map((value) => {
    const inHour = gridSlots.filter((t) => t.startsWith(`${value}:`));
    const withFile = inHour.filter((t) => has(available, t));
    const usable = withFile.filter((t) => t <= limit);
    return { value, disabled: usable.length === 0, noData: withFile.length === 0 };
  });
}

/** The minutes of one hour: disabled when that slot has no file (or is past `limit`). */
export function minuteOptions(
  gridSlots: readonly IsoTime[],
  available: readonly IsoTime[] | null,
  hour: string,
  limit: IsoTime = NO_LIMIT,
): TimeOption[] {
  return gridSlots
    .filter((t) => t.startsWith(`${hour}:`))
    .map((t) => ({
      value: t.slice(3),
      disabled: !has(available, t) || t > limit,
      noData: !has(available, t),
    }));
}

/**
 * The slot to show when `time` may not exist: itself when it does, else the nearest earlier slot,
 * else the nearest later one. Never past `limit`. `null` when nothing qualifies (the day has no
 * slots): the caller keeps the time. `available === null` (unknown) keeps `time` as it is.
 */
export function nearestAvailable(
  available: readonly IsoTime[] | null,
  time: IsoTime,
  limit: IsoTime = NO_LIMIT,
): IsoTime | null {
  if (available === null) return time;
  const ok = available.filter((t) => t <= limit);
  if (ok.length === 0) return null;
  if (ok.includes(time)) return time;
  const before = ok.filter((t) => t < time);
  return before.length ? before[before.length - 1]! : ok[0]!;
}

/** The time limit on `date`: now's clock time on today, none on earlier days. */
export function limitFor(date: IsoDate, now: Date = new Date()): IsoTime {
  return date === todayUtc(now) ? nowTimeUtc(now) : NO_LIMIT;
}

const MAX_DAYS = 400;

/**
 * The previous / next slot with a file, crossing midnight and skipping empty days. A day whose slots
 * are unknown (`slotsOn` returns null) counts as its whole grid, so stepping falls back to the grid
 * step there. Never later than `now`. `null` when there is no slot that way.
 */
export function stepAvailable(
  date: IsoDate,
  time: IsoTime,
  dir: 1 | -1,
  slotsOn: (d: IsoDate) => readonly IsoTime[] | null,
  grid: readonly IsoTime[],
  now: Date = new Date(),
): { date: IsoDate; time: IsoTime } | null {
  const today = todayUtc(now);
  const clock = nowTimeUtc(now);
  const list = (d: IsoDate) => slotsOn(d) ?? grid;
  const first = list(date);
  const here = dir === 1 ? first.find((t) => t > time) : [...first].reverse().find((t) => t < time);
  const ok = (d: IsoDate, t: IsoTime) => d < today || (d === today && t <= clock);
  if (here !== undefined) return ok(date, here) ? { date, time: here } : null;
  let d = date;
  for (let i = 0; i < MAX_DAYS; i++) {
    d = addDays(d, dir);
    if (d > today) return null;
    const l = list(d);
    const t = dir === 1 ? l.find((x) => ok(d, x)) : [...l].reverse().find((x) => ok(d, x));
    if (t !== undefined) return { date: d, time: t };
  }
  return null;
}
