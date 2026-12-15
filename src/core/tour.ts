// Guided tour: step config types and the pure logic behind it (target resolution through shadow
// roots, which steps survive, where the popover goes). No DOM, no Lit, no OL.

export interface TourAction {
  /** Open the drawer panel with this id before highlighting. */
  openPanel?: string;
  /** Close the drawer before highlighting. */
  closePanel?: boolean;
  /**
   * Shadow-DOM path of something to click first, only while the step's target is not showing
   * (for example a collapsed group that hides the rows being described).
   */
  click?: string[];
}

export interface TourStep {
  id: string;
  title: string;
  text: string;
  /** Shadow-DOM path: each entry is a CSS selector, resolved inside the previous match's shadow root. */
  target: string[];
  /** Other paths to try, in order, when `target` is missing or hidden. */
  fallback?: string[][];
  action?: TourAction;
  /** app.json `modules` key; the step is skipped when it is false. */
  module?: string;
}

export interface TourConfig {
  prompt: { text: string; button: string; dismiss: string };
  steps: TourStep[];
}

/** What the resolver needs from a Document, Element or ShadowRoot. */
export interface TreeNode {
  querySelectorAll(selector: string): Iterable<TreeNode>;
  readonly shadowRoot?: TreeNode | null;
}

/**
 * Follow `path` from `root`. The first selector is matched in `root`; every later one inside the
 * previous match's shadow root (or the match itself when it has none). When a selector matches
 * several elements, each is tried in document order. Returns the first final match that
 * `usable` accepts, or null.
 */
export function resolveTarget(
  root: TreeNode,
  path: readonly string[],
  usable: (el: TreeNode) => boolean = () => true,
): TreeNode | null {
  const [sel, ...rest] = path;
  if (sel === undefined) return null;
  let matches: Iterable<TreeNode>;
  try {
    matches = root.querySelectorAll(sel);
  } catch {
    return null; // an invalid selector must not break the tour
  }
  for (const el of matches) {
    if (rest.length === 0) {
      if (usable(el)) return el;
    } else {
      const hit = resolveTarget(el.shadowRoot ?? el, rest, usable);
      if (hit) return hit;
    }
  }
  return null;
}

/** The target of a step: its main path, then each fallback. */
export function resolveStep(
  root: TreeNode,
  step: Pick<TourStep, "target" | "fallback">,
  usable?: (el: TreeNode) => boolean,
): TreeNode | null {
  for (const path of [step.target, ...(step.fallback ?? [])]) {
    const hit = resolveTarget(root, path, usable);
    if (hit) return hit;
  }
  return null;
}

export interface PlanEnv {
  moduleOn: (key: string) => boolean;
  panelExists: (id: string) => boolean;
  /** True when the step's target can be found and seen right now. */
  targetUsable: (step: TourStep) => boolean;
}

/**
 * Steps worth showing. A step is dropped when its module is off, when it opens a panel that does
 * not exist, or (for steps with no action) when its target is missing or hidden. A step with an
 * action is kept, because its target may only appear once the action has run; the tour skips it
 * then if it still cannot be found.
 */
export function planSteps(steps: readonly TourStep[], env: PlanEnv): TourStep[] {
  return steps.filter((s) => {
    if (s.module !== undefined && !env.moduleOn(s.module)) return false;
    if (s.action?.openPanel !== undefined && !env.panelExists(s.action.openPanel)) return false;
    if (s.action) return true;
    return env.targetUsable(s);
  });
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Side = "bottom" | "top" | "right" | "left" | "over";

export interface Placement {
  x: number;
  y: number;
  side: Side;
}

/**
 * Where to put a popover of size `pop` next to `target` inside a `vp`-sized viewport. Tries below,
 * above, right, then left, taking the first that fits whole; otherwise the roomiest side. The
 * result is always clamped on screen.
 */
export function placePopover(
  target: Rect,
  pop: { w: number; h: number },
  vp: { w: number; h: number },
  gap = 14,
  margin = 8,
): Placement {
  const clampX = (x: number) => Math.max(margin, Math.min(x, vp.w - pop.w - margin));
  const clampY = (y: number) => Math.max(margin, Math.min(y, vp.h - pop.h - margin));
  const cx = target.x + target.w / 2 - pop.w / 2;
  const cy = target.y + target.h / 2 - pop.h / 2;
  const room = {
    bottom: vp.h - margin - (target.y + target.h + gap),
    top: target.y - gap - margin,
    right: vp.w - margin - (target.x + target.w + gap),
    left: target.x - gap - margin,
  };
  const need: Record<"bottom" | "top" | "right" | "left", number> = {
    bottom: pop.h,
    top: pop.h,
    right: pop.w,
    left: pop.w,
  };
  const order = ["bottom", "top", "right", "left"] as const;
  let side: (typeof order)[number] | undefined = order.find((s) => room[s] >= need[s]);
  if (!side) {
    const best = order.reduce((a, b) => (room[b] / need[b] > room[a] / need[a] ? b : a));
    // Almost no room anywhere (a target as big as the screen): sit over the target's lower edge.
    if (room[best] < need[best] * 0.4)
      return { x: clampX(cx), y: clampY(vp.h - pop.h - margin), side: "over" };
    side = best;
  }
  switch (side) {
    case "bottom":
      return { x: clampX(cx), y: clampY(target.y + target.h + gap), side };
    case "top":
      return { x: clampX(cx), y: clampY(target.y - gap - pop.h), side };
    case "right":
      return { x: clampX(target.x + target.w + gap), y: clampY(cy), side };
    default:
      return { x: clampX(target.x - gap - pop.w), y: clampY(cy), side };
  }
}

/** Padding of the spotlight around the target, clipped to the viewport. */
export function spotRect(r: Rect, vp: { w: number; h: number }, pad = 4): Rect {
  const x = Math.max(0, r.x - pad);
  const y = Math.max(0, r.y - pad);
  const x2 = Math.min(vp.w, r.x + r.w + pad);
  const y2 = Math.min(vp.h, r.y + r.h + pad);
  return { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) };
}
