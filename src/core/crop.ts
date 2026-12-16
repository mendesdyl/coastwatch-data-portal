// "Crop" mode of the palette editor: the colours stay where they are on the colour range and only
// values inside a narrower window are drawn. Pure helpers (no DOM, no OpenLayers) shared by the URL
// codec, the WMS request builder, the palette bar and the editor.
import type { LayerInstance, ScaleType } from "./types";

export type Crop = [number, number];

/**
 * A crop window clamped into the colour range. Null (no crop) when it is invalid, empty after
 * clamping, or covers the whole range (nothing to crop).
 */
export function clampCrop(crop: Crop | undefined | null, range: [number, number]): Crop | null {
  if (!crop) return null;
  const [a, b] = crop;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const lo = Math.max(range[0], Math.min(a, b));
  const hi = Math.min(range[1], Math.max(a, b));
  if (!(lo < hi)) return null;
  if (lo <= range[0] && hi >= range[1]) return null;
  return [lo, hi];
}

/** Position 0..1 of a value on a colour range, on the linear or the log scale. */
export function rangeFraction(v: number, range: [number, number], scale: ScaleType): number {
  const [lo, hi] = range;
  if (!(hi > lo)) return 0;
  const t =
    scale === "log" && lo > 0 && v > 0
      ? (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))
      : (v - lo) / (hi - lo);
  return Math.min(1, Math.max(0, t));
}

/** Where the crop window starts and ends along the colour palette (0..1 each). */
export function cropFractions(crop: Crop, range: [number, number], scale: ScaleType): [number, number] {
  return [rangeFraction(crop[0], range, scale), rangeFraction(crop[1], range, scale)];
}

/** Value at fraction `t` (0..1) of the crop window, evenly spaced on the scale (log: geometric). */
export function cropValueAt(crop: Crop, t: number, scale: ScaleType): number {
  if (scale === "log" && crop[0] > 0)
    return 10 ** (Math.log10(crop[0]) + t * (Math.log10(crop[1]) - Math.log10(crop[0])));
  return crop[0] + t * (crop[1] - crop[0]);
}

/** The crop that is really in force for an instance (clamped into its range), or null. */
export function effectiveCrop(inst: Pick<LayerInstance, "crop">, range: [number, number]): Crop | null {
  return clampCrop(inst.crop, range);
}

/** The range and crop after switching the editor from Stretch to Crop. */
export function toCropMode(
  window: [number, number],
  defaultRange: [number, number],
  previousRange?: [number, number],
): { range: [number, number]; crop: Crop } {
  // Back to the colour range the user had before narrowing (else the layer default), widened to hold the window.
  const base = previousRange ?? defaultRange;
  const range: [number, number] = [Math.min(base[0], window[0]), Math.max(base[1], window[1])];
  return { range, crop: [window[0], window[1]] };
}

/** The range and crop after switching from Crop to Stretch: the colours span the window. */
export function toStretchMode(crop: Crop): { range: [number, number]; crop: undefined } {
  return { range: [crop[0], crop[1]], crop: undefined };
}
