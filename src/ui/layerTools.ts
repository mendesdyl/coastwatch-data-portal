// Per-layer tools shown in the Active Layers panel. Milestones register buttons (info, ERDDAP,
// download, cart, time series, clone) and editors (palette/range/opacity sections) here.
import type { TemplateResult } from "lit";
import type { LayerConfig, LayerInstance } from "../core/types";
import type { AppContext } from "./context";
import type { IconName } from "./icons";

export interface LayerToolButton {
  id: string;
  label: string;
  icon: IconName;
  order: number;
  applies(cfg: LayerConfig): boolean;
  run(ctx: AppContext, inst: LayerInstance, cfg: LayerConfig, trigger: HTMLElement): void;
}

export interface LayerToolEditor {
  id: string;
  order: number;
  applies(cfg: LayerConfig): boolean;
  render(ctx: AppContext, inst: LayerInstance, cfg: LayerConfig): TemplateResult;
}

const buttons = new Map<string, LayerToolButton>();
const editors = new Map<string, LayerToolEditor>();

export function registerLayerButton(b: LayerToolButton): void {
  buttons.set(b.id, b);
}
export function registerLayerEditor(e: LayerToolEditor): void {
  editors.set(e.id, e);
}
export function layerButtons(cfg: LayerConfig): LayerToolButton[] {
  return [...buttons.values()].filter((b) => b.applies(cfg)).sort((a, b) => a.order - b.order);
}
export function layerEditors(cfg: LayerConfig): LayerToolEditor[] {
  return [...editors.values()].filter((e) => e.applies(cfg)).sort((a, b) => a.order - b.order);
}
