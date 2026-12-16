// Which sub-daily time slots have a file on a given day (hourly and 10-minute layers), from the
// snapshot the scheduled Action writes. The date bar uses it to offer only times that exist.
// Unknown (day outside the snapshot's window, snapshot missing or not loaded yet) is `null`:
// callers then allow every slot on the layer's grid, as before.
import type { IsoDate, IsoTime } from "../core/types";

export interface SlotIndex {
  /** Times ("HH:MM", UTC) with a file for this layer on this day, sorted; null when not known. */
  slotsFor(layerId: string, date: IsoDate): IsoTime[] | null;
  /** Start loading the index if it is not loaded yet (call when a sub-daily layer is active). */
  ensure(): void;
  /** Called when the index finishes loading; returns an unsubscribe. */
  subscribe(fn: () => void): () => void;
}

/** Knows nothing: every slot on the grid stays selectable. */
export const noSlots: SlotIndex = {
  slotsFor: () => null,
  ensure: () => {},
  subscribe: () => () => {},
};
