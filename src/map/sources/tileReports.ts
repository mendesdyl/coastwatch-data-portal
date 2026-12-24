// Tells the user and the fallback chain how a source's tiles are doing: "Loading …" while any is on its way,
// an error when nothing in view could be loaded. Cancelled tiles (see tileFocus.ts) count as neither.
import type { EventsKey } from "ol/events";
import { unByKey } from "ol/Observable";
import type { TileSourceEvent } from "ol/source/Tile";
import type TileImage from "ol/source/TileImage";
import type Tile from "ol/Tile";
import type { LayerContext } from "../registry";
import { wasCancelled } from "../tileFocus";

export interface TileReports {
  /** Forget what is on its way: the date or style changed. */
  reset(): void;
  dispose(): void;
}

/** `ignore`: failed tiles that say nothing about the service (never asked for, e.g. a missing key). */
export function reportTiles(
  source: TileImage,
  ctx: LayerContext,
  uid: string,
  title: string,
  ignore: (tile: Tile) => boolean = () => false,
): TileReports {
  const pending = new Set<Tile>();
  let loaded = 0;
  let failed = 0;
  const onStart = ({ tile }: TileSourceEvent) => {
    if (pending.size === 0) ctx.status({ level: "busy", text: `Loading ${title}…`, uid });
    pending.add(tile);
    ctx.health?.(uid, "request");
  };
  const onEnd =
    (ok: boolean) =>
    ({ tile }: TileSourceEvent) => {
      if (!pending.delete(tile)) return;
      if (!wasCancelled(tile) && !ignore(tile)) {
        ctx.health?.(uid, ok ? "ok" : "fail");
        if (ok) loaded++;
        else failed++;
      }
      if (pending.size > 0) return;
      if (failed > 0 && loaded === 0)
        ctx.status({ level: "error", text: `${title}: could not load image`, uid });
      else ctx.clearStatus?.(uid);
      loaded = failed = 0;
    };
  const events: EventsKey[] = [
    source.on("tileloadstart", onStart),
    source.on("tileloadend", onEnd(true)),
    source.on("tileloaderror", onEnd(false)),
  ];
  return {
    reset() {
      pending.clear();
      loaded = failed = 0;
    },
    dispose() {
      unByKey(events);
      ctx.clearStatus?.(uid);
    },
  };
}
