// The unit temperatures are shown in: one display preference for the whole app, kept in this browser
// (localStorage) and never in the URL, like the theme. null = each layer's own unit.
import { TEMP_UNITS, type TempUnit } from "../core/temperature";
import type { FlagStorage } from "./flags";

export const TEMP_UNIT_KEY = "cw.tempUnit.v1";

export interface TempUnitPref {
  get(): TempUnit | null;
  set(unit: TempUnit): void;
  subscribe(fn: () => void): () => void;
}

export function createTempUnitPref(storage: FlagStorage | null): TempUnitPref {
  let unit: TempUnit | null = null;
  try {
    const saved = storage?.getItem(TEMP_UNIT_KEY);
    unit = TEMP_UNITS.find((u) => u === saved) ?? null;
  } catch {
    /* storage blocked: start with the layers' own units */
  }
  const listeners = new Set<() => void>();
  return {
    get: () => unit,
    set(next) {
      if (next === unit) return;
      unit = next;
      try {
        storage?.setItem(TEMP_UNIT_KEY, next);
      } catch {
        /* full or blocked: the choice lasts until reload */
      }
      [...listeners].forEach((fn) => fn());
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
