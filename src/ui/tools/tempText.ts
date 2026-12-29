// Temperatures as numbers on screen and in the range fields (pure): what is shown for a layer value, and
// what a typed text means in the layer's own unit.
import type { TempView } from "../../core/temperature";

/** A layer value in the shown unit: two decimals at most once converted, the layer's own number otherwise. */
export function shownValue(v: number, view?: TempView | null): number {
  return view?.converted ? Math.round(view.show(v) * 100) / 100 : v;
}

/** The text of a range field holding the layer value `v`. */
export function fieldText(v: number, view?: TempView | null): string {
  return String(view?.converted ? shownValue(v, view) : Number(v.toPrecision(6)));
}

/**
 * A typed text as a layer value (NaN when it is no number). Text that says what a field already shows for
 * one of `keep` gives that value exactly, so rounding for display never drifts a stored range.
 */
export function readField(text: string, keep: readonly number[], view?: TempView | null): number {
  const typed = Number(text);
  const same = keep.find((v) => Number(fieldText(v, view)) === typed);
  if (same !== undefined) return same;
  return view ? view.read(typed) : typed;
}
