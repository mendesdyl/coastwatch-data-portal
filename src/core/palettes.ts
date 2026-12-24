// Which colours a palette id stands for depends on who draws it: ncWMS servers ship their own versions.
import { sourceUrl } from "./sourceChain";
import type { LayerSource, PaletteConfig } from "./types";

const hostOf = (url: string | null | undefined): string => {
  try {
    return new URL(url ?? "").host;
  } catch {
    return "";
  }
};

/**
 * Whether a legend image shows other colours than the map: it comes from another host than the maps do, and the
 * two draw this palette differently.
 */
export function legendDiffers(
  palettes: readonly PaletteConfig[],
  id: string,
  source: LayerSource,
  legendUrl: string | null | undefined,
): boolean {
  if (!legendUrl) return false;
  const stops = palettes.find((p) => p.id === id)?.hostStops ?? {};
  return stops[hostOf(sourceUrl(source))] !== stops[hostOf(legendUrl)];
}

/**
 * The palette as the source's host draws it. `stops` are the portal's original colours, which also paint
 * the services we repaint ourselves; `hostStops` holds the hosts that draw something else.
 */
export function paletteFor(
  palettes: readonly PaletteConfig[],
  id: string,
  source?: LayerSource,
): PaletteConfig | undefined {
  const palette = palettes.find((p) => p.id === id);
  if (!palette?.hostStops || !source) return palette;
  const stops = palette.hostStops[hostOf(sourceUrl(source))];
  return stops ? { ...palette, stops } : palette;
}
