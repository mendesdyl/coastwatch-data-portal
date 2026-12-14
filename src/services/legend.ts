// Legend image URL per layer instance. Source families register a builder (e.g. THREDDS appends
// palette and range); the default is the config's legend URL as-is.
import type { LayerConfig, LayerInstance, LayerSource } from "../core/types";

export type LegendBuilder = (cfg: LayerConfig, inst: LayerInstance) => string | null;

const builders = new Map<LayerSource["type"], LegendBuilder>();

export function registerLegendBuilder(type: LayerSource["type"], b: LegendBuilder): void {
  builders.set(type, b);
}

export function legendUrl(cfg: LayerConfig, inst: LayerInstance): string | null {
  const b = builders.get(cfg.source.type);
  return b ? b(cfg, inst) : (cfg.legend?.url ?? null);
}
