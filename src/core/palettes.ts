// Which colours a palette id stands for depends on who draws it: ncWMS servers ship their own versions.
import { sourceUrl } from "./sourceChain";
import type { LayerSource, PaletteConfig } from "./types";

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
  let host: string;
  try {
    host = new URL(sourceUrl(source) ?? "").host;
  } catch {
    return palette;
  }
  const stops = palette.hostStops[host];
  return stops ? { ...palette, stops } : palette;
}
