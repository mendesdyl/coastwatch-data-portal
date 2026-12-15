// Data credits for the "Source:" line. Pure: the text comes from config (basemap and layer `attribution`).
import type { AppState, Config } from "./types";

const tidy = (s: string) => s.trim().replace(/[.;\s]+$/, "");

/** Basemap credit first, then each visible layer's credit in draw order (bottom → top), without repeats. */
export function sourceCredits(config: Config, state: AppState): string[] {
  const out: string[] = [];
  const add = (text: string | undefined) => {
    const t = text ? tidy(text) : "";
    if (t && !out.includes(t)) out.push(t);
  };
  const { basemaps } = config.app;
  add((basemaps.find((b) => b.id === state.basemap) ?? basemaps[0])?.attribution);
  for (const inst of state.layers) if (inst.visible) add(config.layers.get(inst.id)?.attribution);
  return out;
}

/** "Source: a; b; c", or "" when there is nothing to credit. */
export function formatSource(credits: string[]): string {
  return credits.length ? `Source: ${credits.join("; ")}` : "";
}
