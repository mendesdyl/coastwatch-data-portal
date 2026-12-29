// What the "Source" controls offer and say: the providers of a layer, and who really draws it when that is
// not who one would expect. Pure: cw-source-select and the layer description use it, so they agree.
import { spanCovers, type LayerCoverage } from "../core/coverage";
import { chainOrder, layerVia, primaryIndex, serviceIdAt, serviceOf } from "../core/sourceChain";
import type { Config, IsoDate, LayerConfig } from "../core/types";

type Services = Pick<Config, "app" | "services">;

export interface SourceOption {
  /** services.json id. */
  id: string;
  label: string;
}

/** Whether some entry of the service at `index` in the chain has the day. */
const hasDay = (c: LayerCoverage, index: number, date: IsoDate): boolean =>
  c.spans.some((s) => s.index === index && !s.down && spanCovers(s, date));

/** One option per distinct service of the layer, in config order. Fewer than two = nothing to choose. */
export function sourceOptions(
  config: Services,
  cfg: LayerConfig,
  c: LayerCoverage,
  date: IsoDate,
): SourceOption[] {
  const byId = new Map<string, number[]>();
  for (const i of chainOrder(cfg, { config })) {
    const id = serviceIdAt(config, cfg, i);
    if (id) byId.set(id, [...(byId.get(id) ?? []), i]);
  }
  return [...byId].map(([id, entries]) => {
    const service = config.services?.get(id);
    const fast = service?.speed === 1 ? " (fast)" : "";
    const none = entries.some((i) => hasDay(c, i, date)) ? "" : " (no data for this date)";
    return { id, label: `${service?.shortName ?? service?.name ?? id}${fast}${none}` };
  });
}

export interface DrawnBy {
  provider?: string | undefined;
  prefer?: "fastest" | undefined;
  /** Chain position in use (ctx.active). */
  index: number;
  date: IsoDate;
  lacks?: ((index: number) => boolean) | undefined;
}

/**
 * Why the service that draws the layer is that one, when the user's choice alone does not say:
 * - "chosen": it is the one the user picked;
 * - "fastest": "fastest source first" put it first;
 * - "failed": the first one asked (`name`) could not draw the day;
 * - "no-date": the one the user picked (`name`) has no data for the day;
 * - null: the layer's usual source, automatically.
 */
export type SourceReason =
  | { kind: "chosen" }
  | { kind: "fastest" }
  | { kind: "failed"; name: string }
  | { kind: "no-date"; name: string }
  | null;

export function sourceReason(
  config: Services,
  cfg: LayerConfig,
  c: LayerCoverage,
  { provider, prefer, index, date, lacks }: DrawnBy,
): SourceReason {
  const name = (i: number) => serviceOf(config, layerVia(cfg, i))?.shortName ?? "the usual server";
  const order = chainOrder(cfg, { provider, prefer, config });
  const chosen = order.filter((i) => provider && serviceIdAt(config, cfg, i) === provider);
  if (chosen.length) {
    if (chosen.includes(index)) return { kind: "chosen" };
    const who = name(chosen[0] ?? 0);
    return chosen.some((i) => hasDay(c, i, date))
      ? { kind: "failed", name: who }
      : { kind: "no-date", name: who };
  }
  if (index === 0) return null;
  const first = primaryIndex(cfg, order, date, lacks);
  if (prefer === "fastest" && index === first) return { kind: "fastest" };
  return { kind: "failed", name: name(prefer === "fastest" ? first : 0) };
}
