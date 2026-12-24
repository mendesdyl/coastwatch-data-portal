// Data credits for the "Source:" line. Pure: the text comes from config (basemap and layer `attribution`).
import type { AppState, Config, LayerConfig, LayerInstance } from "./types";

const tidy = (s: string) => s.trim().replace(/[.;\s]+$/, "");

/** Basemap credit first, then each visible layer's credit in draw order (bottom → top), without repeats. */
export function sourceCredits(
  config: Config,
  state: AppState,
  creditFor: (cfg: LayerConfig, inst: LayerInstance) => string | undefined = (cfg) => cfg.attribution,
): string[] {
  const out: string[] = [];
  const add = (text: string | undefined) => {
    const t = text ? tidy(text) : "";
    if (t && !out.includes(t)) out.push(t);
  };
  const { basemaps } = config.app;
  add((basemaps.find((b) => b.id === state.basemap) ?? basemaps[0])?.attribution);
  for (const inst of state.layers) {
    const cfg = config.layers.get(inst.id);
    if (cfg && inst.visible) add(creditFor(cfg, inst));
  }
  return out;
}

/** "Source: a; b; c", or "" when there is nothing to credit. */
export function formatSource(credits: string[]): string {
  return credits.length ? `Source: ${credits.join("; ")}` : "";
}

/** A credit line cut into plain text and https links (a licence may require a DOI in the credit). */
export function linkParts(text: string): { text: string; href?: string }[] {
  // Punctuation that ends a sentence or a list item is not part of the address.
  return text
    .split(/(https:\/\/[^\s<>"]*[^\s<>".,;:)\]])/)
    .map((part, i) => (i % 2 ? { text: part, href: part } : { text: part }))
    .filter((p) => p.text);
}
