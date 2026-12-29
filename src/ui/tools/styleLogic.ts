// Pure logic behind the palette window (no Lit, no DOM): slider ⇄ value mapping for linear and log
// scales, and validation of manually typed ranges.
import { isRepainted } from "../../core/sourceChain";
import type { TempView } from "../../core/temperature";
import type { LayerConfig, LayerInstance, ScaleType } from "../../core/types";
import { fieldText, readField } from "./tempText";

/** Resolution of the range sliders. */
export const SLIDER_STEPS = 1000;

export interface Bounds {
  min: number;
  max: number;
}

/** Slider bounds from config (falls back to the default range, widened if the range escapes it). */
export function sliderBounds(cfg: LayerConfig, range: [number, number]): Bounds {
  const s = cfg.style;
  let min = s?.sliderMin ?? s?.min ?? range[0];
  let max = s?.sliderMax ?? s?.max ?? range[1];
  min = Math.min(min, range[0]);
  max = Math.max(max, range[1]);
  return { min, max };
}

/** Log sliders need positive bounds; returns the lowest usable bound. */
function logFloor(b: Bounds): number {
  return b.min > 0 ? b.min : Math.max(b.max / 1e6, Number.MIN_VALUE);
}

/** Slider position (0..SLIDER_STEPS) → value. */
export function positionToValue(pos: number, b: Bounds, scale: ScaleType): number {
  const t = Math.min(1, Math.max(0, pos / SLIDER_STEPS));
  if (scale === "log") {
    const lo = Math.log10(logFloor(b));
    const hi = Math.log10(b.max);
    return 10 ** (lo + t * (hi - lo));
  }
  return b.min + t * (b.max - b.min);
}

/** Value → slider position (rounded, clamped to 0..SLIDER_STEPS). */
export function valueToPosition(v: number, b: Bounds, scale: ScaleType): number {
  let t: number;
  if (scale === "log") {
    const lo = Math.log10(logFloor(b));
    const hi = Math.log10(b.max);
    t = hi === lo ? 0 : (Math.log10(Math.max(v, 1e-300)) - lo) / (hi - lo);
  } else {
    t = b.max === b.min ? 0 : (v - b.min) / (b.max - b.min);
  }
  return Math.min(SLIDER_STEPS, Math.max(0, Math.round(t * SLIDER_STEPS)));
}

/** Round a slider-derived value to a readable number of significant digits. */
export function tidy(v: number): number {
  return Number(v.toPrecision(4));
}

export type RangeCheck = { ok: true; range: [number, number] } | { ok: false; error: string };

/** How the typed texts relate to the layer's values (ranges are always in the layer's own unit). */
export interface FieldContext {
  /** The unit the fields are in, for a temperature layer. */
  view?: TempView | null;
  /** The range the fields were showing: an unchanged text keeps its exact value. */
  current?: [number, number];
}

/** Validate manual min/max entry (strings from the inputs). Messages use the unit that was typed in. */
export function checkManualRange(
  minText: string,
  maxText: string,
  scale: ScaleType,
  { view, current }: FieldContext = {},
): RangeCheck {
  if (minText.trim() === "" || maxText.trim() === "")
    return { ok: false, error: "Enter both a minimum and a maximum." };
  const lo = readField(minText, current ? [current[0]] : [], view);
  const hi = readField(maxText, current ? [current[1]] : [], view);
  if (!Number.isFinite(lo) || !Number.isFinite(hi))
    return { ok: false, error: "Minimum and maximum must be numbers." };
  if (lo >= hi) return { ok: false, error: "Minimum must be less than maximum." };
  if (scale === "log" && lo <= 0) return { ok: false, error: logFloorError(view) };
  return { ok: true, range: [lo, hi] };
}

export function logFloorError(view?: TempView | null): string {
  return `A log scale needs a minimum above ${fieldText(0, view)}.`;
}

/** Validate a manually typed crop window: a valid range that lies inside the colour range. */
export function checkManualCrop(
  minText: string,
  maxText: string,
  colourRange: [number, number],
  scale: ScaleType,
  context: FieldContext = {},
): RangeCheck {
  const res = checkManualRange(minText, maxText, scale, context);
  if (!res.ok) return res;
  const { view } = context;
  // A colour limit typed as it reads in the shown unit is that limit, not a hair outside it.
  const [lo, hi] = [minText, maxText].map((text, i) => {
    const limit = colourRange[i] as number;
    return Number(text) === Number(fieldText(limit, view)) ? limit : (res.range[i] as number);
  }) as [number, number];
  if (lo < colourRange[0] || hi > colourRange[1]) {
    const [from, to] = view?.converted ? colourRange.map((v) => fieldText(v, view)) : colourRange;
    return { ok: false, error: `Keep the crop inside the colours' range, ${from} to ${to}.` };
  }
  return { ok: true, range: [lo, hi] };
}

/** Palette ids to offer: the featured ones, preceded by the active palette when it isn't among them. */
export function paletteChoices<T extends { id: string; featured?: boolean }>(all: T[], active: string): T[] {
  const featured = all.filter((p) => p.featured);
  if (featured.some((p) => p.id === active)) return featured;
  const cur = all.find((p) => p.id === active);
  return cur ? [cur, ...featured] : featured;
}

/** Patch that returns an instance to the layer's configured style. */
export function resetPatch(): Partial<LayerInstance> {
  return { palette: undefined, range: undefined, scale: undefined, outside: undefined, crop: undefined };
}

/**
 * True when palette, range and crop edits show on the map. `cfg` is the layer's own config, `drawn` the
 * config of the service in use: a stand-in only takes them when it is a WMS or is repainted here.
 */
export function canStyle(cfg: LayerConfig, drawn: LayerConfig = cfg): boolean {
  if (!cfg.style) return false;
  return drawn === cfg || drawn.source.type === "thredds-wms" || isRepainted(drawn.source);
}

/** Colour bands of the layer. Pass the layer's own config: a stand-in service keeps the same bands. */
export function bandsFor(cfg: LayerConfig): number | undefined {
  const n = cfg.source.type === "thredds-wms" ? Number(cfg.source.params?.["NUMCOLORBANDS"]) : NaN;
  return Number.isFinite(n) ? n : undefined;
}
