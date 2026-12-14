// Latest available date per layer, from public/snapshots/latest.json (no DOM). Everything here
// degrades to "no information" when the snapshot is missing or a layer has no entry.
import { setDate } from "../core/actions";
import type { Store } from "../core/store";
import type { AppState, Config, IsoDate, IsoTime } from "../core/types";
import type { StatusBus } from "./status";
import type { LatestSnapshot, SnapshotClient } from "./snapshots";

export interface LatestEntry {
  latest: IsoDate;
  latestTime?: IsoTime;
}

export interface LatestDates {
  latestFor(layerId: string): LatestEntry | undefined;
}

export const noLatestDates: LatestDates = { latestFor: () => undefined };

export function createLatestDates(snapshot: LatestSnapshot | null): LatestDates {
  const layers = snapshot?.layers ?? {};
  return {
    latestFor: (id) => {
      const e = Object.hasOwn(layers, id) ? layers[id] : undefined;
      return e && /^\d{4}-\d{2}-\d{2}$/.test(e.latest) ? e : undefined;
    },
  };
}

/** Loads latest.json once (the client caches it). A missing or broken snapshot gives an empty lookup. */
export async function loadLatestDates(client: Pick<SnapshotClient, "latest">): Promise<LatestDates> {
  try {
    return createLatestDates(await client.latest());
  } catch {
    return noLatestDates;
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-11" → "11 Dec 2026". */
export function formatDay(d: IsoDate): string {
  const [y, m, day] = d.split("-");
  return `${Number(day)} ${MONTHS[Number(m) - 1] ?? m} ${y}`;
}

/** "11 Dec 2026", plus "23:50 UTC" for sub-daily layers. */
export function formatLatest(e: LatestEntry): string {
  return e.latestTime ? `${formatDay(e.latest)} ${e.latestTime} UTC` : formatDay(e.latest);
}

/**
 * First load with no date in the URL: if the first active layer's newest data is older than the
 * default date, start there (with its latest time for sub-daily layers). A date in the URL wins.
 */
export function applyLatestDate(state: AppState, latest: LatestDates, urlHasDate: boolean): AppState {
  if (urlHasDate) return state;
  const first = state.layers[0];
  const e = first && !first.date ? latest.latestFor(first.id) : undefined;
  if (!e || e.latest >= state.date) return state;
  return setDate(state, e.latest, e.latestTime ?? null);
}

const noticeKey = (uid: string) => `latest:${uid}`;

/**
 * When the user turns on a layer whose newest data is older than the selected date, say so with a
 * button that moves the date. Never moves the date by itself. The message clears when the layer is
 * removed or the date is no longer past the layer's latest.
 */
export function watchLatestNotices(
  store: Store<AppState>,
  config: Config,
  latest: LatestDates,
  status: Pick<StatusBus, "push" | "clearFor">,
): () => void {
  const open = new Map<string, string>(); // layer uid → latest date it was announced for
  return store.subscribe((next, prev) => {
    if (next.layers === prev.layers && next.date === prev.date) return;
    const live = new Set(next.layers.map((l) => l.uid));
    for (const uid of [...open.keys()]) {
      const inst = next.layers.find((l) => l.uid === uid);
      const e = inst && latest.latestFor(inst.id);
      if (!live.has(uid) || !e || next.date <= e.latest) {
        status.clearFor(noticeKey(uid));
        open.delete(uid);
      }
    }
    if (next.layers === prev.layers) return;
    const before = new Set(prev.layers.map((l) => l.uid));
    for (const inst of next.layers) {
      if (before.has(inst.uid) || inst.date) continue;
      const e = latest.latestFor(inst.id);
      if (!e || next.date <= e.latest) continue;
      const title = config.layers.get(inst.id)?.title ?? inst.id;
      open.set(inst.uid, e.latest);
      status.push({
        level: "info",
        uid: noticeKey(inst.uid),
        text: `${title}: newest data is ${formatDay(e.latest)}`,
        action: {
          label: "Go to that date",
          run: () => store.update((s) => setDate(s, e.latest, e.latestTime ?? null)),
        },
      });
    }
  });
}
