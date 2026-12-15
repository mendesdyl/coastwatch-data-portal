// Which ends of the phone rail have buttons scrolled out of view. Pure (no DOM), so it is unit tested.

export interface RailCue {
  /** Buttons are hidden before the start edge (left in LTR). */
  start: boolean;
  /** Buttons are hidden past the end edge. */
  end: boolean;
}

/** `scrollLeft` is negative in right-to-left layouts in modern browsers; only its size matters here. */
export function railCue(scrollLeft: number, clientWidth: number, scrollWidth: number): RailCue {
  const scrolled = Math.abs(scrollLeft);
  return { start: scrolled > 1, end: scrolled + clientWidth < scrollWidth - 1 };
}

/** Distance one chevron tap scrolls: most of the visible width, so the last button stays in view. */
export function railPage(clientWidth: number): number {
  return Math.max(1, Math.round(clientWidth * 0.75));
}

/**
 * How far to scroll (positive = toward the end) so a focused button is not under a chevron: it must lie
 * inside the rail's box shrunk by `inset` on each side that currently shows a chevron. 0 when it already does.
 */
export function railNudge(
  btn: { left: number; right: number },
  rail: { left: number; right: number },
  cue: RailCue,
  inset: number,
): number {
  const left = rail.left + (cue.start ? inset : 0);
  const right = rail.right - (cue.end ? inset : 0);
  if (btn.right > right) return btn.right - right;
  if (btn.left < left) return btn.left - left;
  return 0;
}
