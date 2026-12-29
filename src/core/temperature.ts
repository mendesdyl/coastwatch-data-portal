// Temperatures in the unit the user picked. State, URL and requests stay in a layer's own units; this only
// converts what is shown and what is typed. Pure.
import type { LayerStyle } from "./types";

export type TempUnit = "K" | "C" | "F";
export const TEMP_UNITS: readonly TempUnit[] = ["K", "C", "F"];

/** A temperature has an offset between units (273.15 K = 0 °C); a difference of two only has a scale. */
export type TempKind = "absolute" | "difference";

/** Units text as in units.json, so labels and tooltips come from the same glossary. */
export const TEMP_UNIT_NAMES: Record<TempUnit, string> = {
  K: "Kelvin",
  C: "degrees Celsius",
  F: "degrees Fahrenheit",
};

/** The temperature unit a units text names ("Kelvin", "deg C", ERDDAP's "degree_C"), or null for anything else. */
export function tempUnitOf(units: string | undefined): TempUnit | null {
  const u = (units ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, " ");
  if (/^(k|kelvins?|degrees? k(elvin)?|deg k)$/.test(u)) return "K";
  if (/^(°c|celsius|deg(rees?)? ?c(elsius)?)$/.test(u)) return "C";
  if (/^(°f|fahrenheit|deg(rees?)? ?f(ahrenheit)?)$/.test(u)) return "F";
  return null;
}

/** Drops float noise (0.1 + 0.2), keeps every digit a measurement can have. */
const clean = (v: number): number => Number(v.toPrecision(9));

export function convertTemp(v: number, from: TempUnit, to: TempUnit, kind: TempKind = "absolute"): number {
  if (from === to) return v;
  if (kind === "difference") {
    if (from === "F") return clean((v * 5) / 9);
    return to === "F" ? clean((v * 9) / 5) : v;
  }
  const c = from === "K" ? v - 273.15 : from === "F" ? ((v - 32) * 5) / 9 : v;
  return clean(to === "K" ? c + 273.15 : to === "F" ? (c * 9) / 5 + 32 : c);
}

/** How a temperature layer is shown. */
export interface TempView {
  unit: TempUnit;
  kind: TempKind;
  /** Units text for renderUnits(): the layer's own while nothing is converted. */
  units: string;
  /** True when shown values differ from the layer's own. */
  converted: boolean;
  /** Layer value → shown value. */
  show(v: number): number;
  /** Shown (typed) value → layer value. */
  read(v: number): number;
}

/** The view of a layer's values in the preferred unit (null = the layer's own); null when they are no temperatures. */
export function tempView(
  style: Pick<LayerStyle, "units" | "temperature"> | undefined,
  preferred: TempUnit | null,
): TempView | null {
  const own = tempUnitOf(style?.units);
  if (!style || !own || style.temperature === "none") return null;
  const kind = style.temperature ?? "absolute";
  const unit = preferred ?? own;
  const converted = unit !== own;
  return {
    unit,
    kind,
    units: converted ? TEMP_UNIT_NAMES[unit] : style.units,
    converted,
    show: (v) => convertTemp(v, own, unit, kind),
    read: (v) => convertTemp(v, unit, own, kind),
  };
}
