// Pure geometry for movable windows (no DOM): clamping to the viewport, keyboard steps, first placement.
import type { WindowSpec } from "../core/ui";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Viewport {
  width: number;
  height: number;
}
export interface MinSize {
  minWidth: number;
  minHeight: number;
}

/** Gap kept to the viewport edge on first placement. */
export const EDGE = 8;
/** Default distance of a new window from the top (below the app's top bar). */
export const TOP = 56;
export const STEP = 10;
export const BIG_STEP = 50;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Keep a window fully inside the viewport. The size is limited to the viewport (a viewport smaller than
 * the minimum wins over the minimum), then the position is pulled in.
 */
export function clampRect(r: Rect, vp: Viewport, min: MinSize): Rect {
  const width = clamp(r.width, Math.min(min.minWidth, vp.width), vp.width);
  const height = clamp(r.height, Math.min(min.minHeight, vp.height), vp.height);
  return {
    width,
    height,
    x: clamp(r.x, 0, vp.width - width),
    y: clamp(r.y, 0, vp.height - height),
  };
}

export function moveBy(r: Rect, dx: number, dy: number, vp: Viewport, min: MinSize): Rect {
  return clampRect({ ...r, x: r.x + dx, y: r.y + dy }, vp, min);
}

/** Grow or shrink from the top-left corner; the window never grows past the viewport edge. */
export function resizeBy(r: Rect, dw: number, dh: number, vp: Viewport, min: MinSize): Rect {
  const minW = Math.min(min.minWidth, vp.width);
  const minH = Math.min(min.minHeight, vp.height);
  const width = clamp(r.width + dw, minW, Math.max(minW, vp.width - r.x));
  const height = clamp(r.height + dh, minH, Math.max(minH, vp.height - r.y));
  return clampRect({ ...r, width, height }, vp, min);
}

/** Where a window opens the first time: its anchor (or explicit x/y), inside the viewport. */
export function initialRect(spec: WindowSpec, vp: Viewport): Rect {
  const width = Math.min(spec.width, Math.max(0, vp.width - 2 * EDGE));
  const height = Math.min(spec.height, Math.max(0, vp.height - TOP - EDGE));
  const x =
    spec.x ??
    (spec.anchor === "left"
      ? EDGE
      : spec.anchor === "center"
        ? (vp.width - width) / 2
        : vp.width - width - EDGE);
  return clampRect({ x: Math.round(x), y: spec.y ?? TOP, width, height }, vp, spec);
}

/** A stored rect is only trusted when all four numbers are finite. */
export function parseStoredRect(raw: string | null): Rect | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const vals = [o.x, o.y, o.width, o.height];
    if (!vals.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
    return { x: o.x as number, y: o.y as number, width: o.width as number, height: o.height as number };
  } catch {
    return null;
  }
}

/** Arrow key to a movement (dx, dy), or null for any other key. */
export function arrowDelta(key: string, big: boolean): [number, number] | null {
  const s = big ? BIG_STEP : STEP;
  switch (key) {
    case "ArrowLeft":
      return [-s, 0];
    case "ArrowRight":
      return [s, 0];
    case "ArrowUp":
      return [0, -s];
    case "ArrowDown":
      return [0, s];
    default:
      return null;
  }
}

/**
 * A window docked beside the open drawer: same top, width and height as the drawer, `gap` px to its right.
 * Where that does not fit the viewport it is pulled in as little as needed (so it may overlap the map,
 * and covers the drawer only when the viewport is too narrow for both). On a phone the drawer is a
 * full-width sheet, so the window takes exactly its box. With no drawer the result is null.
 */
export function dockRect(
  drawer: Rect | null,
  gap: number,
  vp: Viewport,
  min: MinSize,
  phone: boolean,
): Rect | null {
  if (!drawer || !(drawer.width > 0) || !(drawer.height > 0)) return null;
  if (phone) return { ...drawer };
  return clampRect(
    { x: drawer.x + drawer.width + gap, y: drawer.y, width: drawer.width, height: drawer.height },
    vp,
    min,
  );
}
