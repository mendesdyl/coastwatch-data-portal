// The "this layer has no data for this date" notice: which status messages become notices, and where
// the "jump to the last day of data" button goes. Pure (no DOM), so it is unit-tested in Node.
import { layerRange } from "../core/layerRange";
import type { AppState, Config, IsoDate, IsoTime } from "../core/types";
import { formatDay, formatLatest, noDataWhen, type LatestDates } from "./latestDates";
import type { StatusEntry } from "./status";

export interface JumpTarget {
  date: IsoDate;
  time: IsoTime | null;
  /** "12 Dec 2026" (plus "23:50 UTC" for a sub-daily layer). */
  label: string;
}

export interface NoDataNotice {
  /** The layer instance's uid: one notice per instance, and the key the UI keeps its element by. */
  key: string;
  /** Id of the status entry, for dismissing. */
  statusId: number;
  title: string;
  text: string;
  /** Null when the last day is unknown, already the selected date, or the layer is date-pinned. */
  jump: JumpTarget | null;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The layer's last day of data: the snapshot's latest (with its time), else the end of an ended layer's
 * configured range when that is a full date. Null when neither is known.
 */
export function lastDayOf(config: Config, latest: LatestDates, layerId: string): JumpTarget | null {
  const e = latest.latestFor(layerId);
  if (e) return { date: e.latest, time: e.latestTime ?? null, label: formatLatest(e) };
  const cfg = config.layers.get(layerId);
  if (!cfg || cfg.status !== "ended") return null;
  const end = layerRange(cfg).end;
  return end && ISO_DAY.test(end) ? { date: end, time: null, label: formatDay(end) } : null;
}

/** The last day, before `date`, that a backup service with an end date still covers. */
function backupDayBefore(config: Config, layerId: string, date: IsoDate): JumpTarget | null {
  const ends = (config.layers.get(layerId)?.fallbacks ?? []).flatMap((f) =>
    f.end && f.end < date ? [f.end] : [],
  );
  const end = ends.sort().at(-1);
  return end ? { date: end, time: null, label: formatDay(end) } : null;
}

/** The notices for the status entries that carry `noData`, newest last, one per layer instance. */
export function noDataNotices(
  entries: readonly StatusEntry[],
  state: AppState,
  config: Config,
  latest: LatestDates,
): NoDataNotice[] {
  const byLayer = new Map<string, StatusEntry>();
  for (const e of entries) {
    if (!e.noData) continue;
    const key = e.noData.layerUid ?? e.uid ?? `status:${e.id}`;
    byLayer.delete(key); // a later entry for the same layer replaces the earlier one, and moves last
    byLayer.set(key, e);
  }
  const out: NoDataNotice[] = [];
  for (const [key, e] of byLayer) {
    const nd = e.noData;
    if (!nd) continue;
    const inst = state.layers.find((l) => l.uid === key);
    // A message for a layer that has since been removed is stale.
    if (!inst) continue;
    const title = config.layers.get(nd.layerId)?.title ?? nd.layerId;
    let jump = inst?.date ? null : lastDayOf(config, latest, nd.layerId);
    if (jump && jump.date === nd.date && (jump.time ?? null) === (nd.time ?? null)) jump = null;
    // Not a gap after the last day: the own source failed on a day it lists, so its last day may well fail
    // too. A day that a backup covers is the safer offer.
    if (!inst.date && (!jump || jump.date > nd.date))
      jump = backupDayBefore(config, nd.layerId, nd.date) ?? jump;
    out.push({
      key,
      statusId: e.id,
      title,
      text: `${title} has no data for ${noDataWhen(nd.date, nd.time)}.`,
      jump,
    });
  }
  return out;
}

/** Accessible name of the jump button: contains the visible "Jump to …" text. */
export function jumpName(n: NoDataNotice): string {
  return n.jump ? `Jump to ${n.jump.label}, the last day with data for ${n.title}` : "";
}

/**
 * Bottom offset (px from the viewport's bottom edge) that puts the notices' lower edge at the date bar's
 * top edge; null when the bar isn't on screen (full map), so CSS falls back to the source line.
 */
export function anchorOffset(viewportH: number, bar: { top: number; height: number } | null): number | null {
  if (!bar || bar.height <= 0) return null;
  return Math.max(0, Math.round(viewportH - bar.top));
}
