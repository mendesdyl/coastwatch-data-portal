// Drawer panels shown in the icon rail. Milestones add panels by calling registerPanel() from
// their own module; the rail and drawer render whatever is registered, in `order`.
import type { IconName } from "./icons";

export interface PanelDef {
  id: string;
  label: string;
  icon: IconName;
  /** Custom element tag; the element receives the `ctx` property. */
  tag: string;
  order: number;
  /** app.json `modules` key; when set to false the panel is hidden. Absent = always on. */
  module?: string;
  placement?: "top" | "bottom";
  /** Keyboard shortcut (single key, no modifiers) that opens the panel. */
  key?: string;
}

const panels = new Map<string, PanelDef>();

export function registerPanel(def: PanelDef): void {
  panels.set(def.id, def);
}

export function listPanels(modules: Record<string, boolean>): PanelDef[] {
  return [...panels.values()]
    .filter((p) => !p.module || modules[p.module] !== false)
    .sort((a, b) => a.order - b.order);
}
