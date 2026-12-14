// Pointer-based drag to reorder the (top-first) layer list. Works with mouse, pen and touch
// (the handle sets touch-action: none). The keyboard and the move buttons are the accessible path.

/** Insertion slot (0..n) for pointer position y, given each row's vertical midpoint, top-first. */
export function slotAt(mids: number[], y: number): number {
  let slot = 0;
  for (const m of mids) if (y > m) slot += 1;
  return slot;
}

/** Display index the dragged row ends up at when dropped into `slot` (an insertion gap). */
export function indexAfterDrop(from: number, slot: number): number {
  return slot > from ? slot - 1 : slot;
}

/**
 * Start dragging row `from` of `list` (its <li> children, top-first). Calls onDrop(finalDisplayIndex)
 * on release when the position changed. Marks the target row with data-drop="before|after".
 */
export function startDrag(
  e: PointerEvent,
  list: HTMLElement,
  from: number,
  onDrop: (displayIndex: number) => void,
): void {
  if (e.button !== 0 && e.pointerType === "mouse") return;
  const handle = e.currentTarget as HTMLElement;
  const rows = [...list.children] as HTMLElement[];
  const dragged = rows[from];
  if (!dragged) return;
  e.preventDefault();
  handle.setPointerCapture(e.pointerId);
  dragged.dataset["dragging"] = "";
  let slot = from;

  const mark = () => {
    for (const r of rows) delete r.dataset["drop"];
    if (slot < rows.length) rows[slot]?.setAttribute("data-drop", "before");
    else rows[rows.length - 1]?.setAttribute("data-drop", "after");
  };
  const move = (ev: PointerEvent) => {
    const mids = rows.map((r) => {
      const b = r.getBoundingClientRect();
      return b.top + b.height / 2;
    });
    slot = slotAt(mids, ev.clientY);
    mark();
  };
  const end = (ev: PointerEvent) => {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", end);
    handle.removeEventListener("pointercancel", end);
    if (handle.hasPointerCapture(ev.pointerId)) handle.releasePointerCapture(ev.pointerId);
    for (const r of rows) {
      delete r.dataset["drop"];
      delete r.dataset["dragging"];
    }
    if (ev.type === "pointercancel") return;
    const to = indexAfterDrop(from, slot);
    if (to !== from) onDrop(to);
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}
