// Pure helpers for "xyz-time" sources: which time slot a layer shows and the URL of a tile.
// No OpenLayers here, so the URL rules are unit-tested in Node.
import { isSubDaily, parseStep } from "../../core/steps";
import type { AppState, IsoDate, IsoTime, LayerInstance, XyzTimeSource } from "../../core/types";
import { fillTileTokens, fillTimeTokens, gridResolutions, snapTime } from "../../time/template";

export interface Slot {
  date: IsoDate;
  /** Null for daily and static sources. */
  time: IsoTime | null;
}

/**
 * The date (and time of day, for sub-daily sources) a layer shows. A date-pinned instance keeps its
 * date. Sub-daily times snap down to the source's step, so 12:07 asks for the 12:00 slot; an unset
 * time reads as 00:00, which is what the date bar displays.
 */
export function slotFor(src: XyzTimeSource, inst: LayerInstance, state: AppState): Slot {
  const step = src.time ? parseStep(src.time.step) : null;
  const date = inst.date ?? state.date;
  if (!step || !isSubDaily(step)) return { date, time: null };
  return { date, time: snapTime(state.time ?? "00:00", step.minutes) };
}

/** Tile rows at grid level `z` (OpenLayers zoom): the root level is one tile tall. */
export function rowsAt(src: XyzTimeSource, z: number): number {
  const grid = src.grid;
  if (!grid) return 2 ** z;
  const height = grid.extent[3] - grid.extent[1];
  const res = gridResolutions(height, src.tileSize, z + 1)[z] as number;
  return Math.max(1, Math.round(height / (res * src.tileSize)));
}

/** URL of tile [z, x, y] (y counted from the top, as OpenLayers 10 does) for a slot. */
export function tileUrl(src: XyzTimeSource, slot: Slot, tile: [number, number, number]): string {
  const [z, x, y] = tile;
  const dated = fillTimeTokens(src.url, slot.date, slot.time);
  return fillTileTokens(dated, { z, x, y }, rowsAt(src, z), src.grid?.zoomOffset ?? 0);
}
