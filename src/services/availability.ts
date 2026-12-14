// Runtime availability of a layer, beyond the static `status` in config: a family registers a check
// (e.g. "is the snapshot file there?"), and the layer list disables layers whose check returns a
// reason. Checks never throw; a failure to check means "assume available".
import type { AppConfig, LayerConfig, LayerSource } from "../core/types";
import type { SnapshotClient } from "./snapshots";

export interface AvailabilityEnv {
  app: AppConfig;
  snapshots: SnapshotClient;
}

/** Returns a human-readable reason when the layer cannot be shown, else null. */
export type AvailabilityCheck = (
  cfg: LayerConfig,
  env: AvailabilityEnv,
) => string | null | Promise<string | null>;

const checks = new Map<LayerSource["type"], AvailabilityCheck>();

export function registerAvailability(type: LayerSource["type"], check: AvailabilityCheck): void {
  checks.set(type, check);
}

export function hasAvailabilityCheck(cfg: LayerConfig): boolean {
  return checks.has(cfg.source.type);
}

export async function checkAvailability(cfg: LayerConfig, env: AvailabilityEnv): Promise<string | null> {
  const check = checks.get(cfg.source.type);
  if (!check) return null;
  try {
    return await check(cfg, env);
  } catch {
    return null;
  }
}
