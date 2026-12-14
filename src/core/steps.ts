// Native time steps (ISO-8601 durations like "P1D", "P1M", "PT10M") and stepping a date by one.
import { addDays, addMinutes, addMonths, todayUtc } from "./dates";
import type { AppState, Config, IsoDate, IsoTime } from "./types";

export interface Step {
  months: number;
  days: number;
  minutes: number;
}

const DURATION = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/;

export function parseStep(s: string): Step | null {
  const m = DURATION.exec(s);
  if (!m || s === "P" || s.endsWith("T")) return null;
  const n = (i: number) => Number(m[i] ?? 0);
  const step = { months: n(1) * 12 + n(2), days: n(3) * 7 + n(4), minutes: n(5) * 60 + n(6) };
  return step.months || step.days || step.minutes ? step : null;
}

/** Approximate length in minutes, only for comparing steps. */
export function stepMinutes(s: Step): number {
  return s.months * 30 * 1440 + s.days * 1440 + s.minutes;
}

export const DAY: Step = { months: 0, days: 1, minutes: 0 };

export function isSubDaily(s: Step): boolean {
  return s.months === 0 && s.days === 0 && s.minutes > 0;
}

/** Finest native step among layers that follow the app date; one day when none declare one. */
export function finestStep(state: AppState, config: Config): Step {
  let best: Step | null = null;
  for (const inst of state.layers) {
    if (inst.date) continue;
    const src = config.layers.get(inst.id)?.source;
    const t = src && "time" in src ? src.time : undefined;
    const s = t ? parseStep(t.step) : null;
    if (s && (!best || stepMinutes(s) < stepMinutes(best))) best = s;
  }
  return best ?? DAY;
}

/** Move date (and time, for sub-daily steps) by dir × step. Never goes past `max`. */
export function stepDate(
  date: IsoDate,
  time: IsoTime | null,
  step: Step,
  dir: 1 | -1,
  max: IsoDate = todayUtc(),
): { date: IsoDate; time: IsoTime | null } {
  let d = date;
  let t = time;
  if (isSubDaily(step)) {
    const r = addMinutes(d, t ?? "00:00", dir * step.minutes);
    d = r.date;
    t = r.time;
  } else {
    if (step.months) d = addMonths(d, dir * step.months);
    if (step.days) d = addDays(d, dir * step.days);
  }
  if (d > max) return { date: max, time: t };
  return { date: d, time: t };
}
