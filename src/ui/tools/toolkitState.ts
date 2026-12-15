// Toolkit state that outlives the panel (the drawer removes a closed panel from the DOM): which record of
// which points module is selected, the module records and series read from snapshots, and the map side
// (click a record on the map, marker, outline). Bound once at start-up by bindToolkit(ctx).
import { toggleLayer, addLayer } from "../../core/actions";
import type { LonLat, ToolkitModule } from "../../core/types";
import { onRecordPick } from "../../map/featurePick";
import { toolkitOverlay } from "../../map/toolkitOverlay";
import { fillTemplate, parsePaths, type SeriesSnapshot } from "../../services/toolkit";
import type { AppContext } from "../context";

export interface ToolkitRecord {
  id: string;
  lon: number;
  lat: number;
  [k: string]: unknown;
}

export interface Selection {
  moduleId: string;
  id: string;
}

type Listener = () => void;

let ctx: AppContext | null = null;
let selection: Selection | null = null;
let module: string | null = null;
let outline: { key: string; state: "off" | "loading" | "on" | "error" } = { key: "", state: "off" };
let chartOpen = false;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((f) => f());

export const toolkit = {
  subscribe(fn: Listener): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  selection: (): Selection | null => selection,
  /** Module the panel shows (set by picking one, or by clicking a record on the map). */
  currentModule: (): string | null => module,
  setModule(id: string): void {
    module = id;
    emit();
  },
  outline: () => outline,
  /** True while the graph window should be showing the selected record. */
  chartOpen: (): boolean => chartOpen,
  openChart(): void {
    if (selection && !chartOpen) {
      chartOpen = true;
      emit();
    }
  },
  closeChart(): void {
    if (chartOpen) {
      chartOpen = false;
      emit();
    }
  },

  /** Records of a points module (from its layer's snapshot file); [] when the snapshot is missing. */
  async records(m: ToolkitModule): Promise<ToolkitRecord[]> {
    const cfg = m.layer ? ctx?.config.layers.get(m.layer) : undefined;
    if (!ctx || !cfg || cfg.source.type !== "snapshot-points") return [];
    const json = await ctx.snapshots.json<Record<string, unknown>>(cfg.source.file);
    const list = json?.[cfg.source.records];
    const idKey = cfg.source.idField ?? "id";
    const lonKey = cfg.source.lonField ?? "lon";
    const latKey = cfg.source.latField ?? "lat";
    if (!Array.isArray(list)) return [];
    return (list as Record<string, unknown>[])
      .filter((r) => typeof r[lonKey] === "number" && typeof r[latKey] === "number")
      .map((r) => ({ ...r, id: String(r[idKey]), lon: r[lonKey] as number, lat: r[latKey] as number }));
  },

  /** The module's series snapshot, or null when the scheduled job has not produced it. */
  series(m: ToolkitModule): Promise<SeriesSnapshot | null> {
    if (!ctx || !m.series) return Promise.resolve(null);
    return ctx.snapshots.json<SeriesSnapshot>(m.series.file);
  },

  /** Select a record: marker on the map, panel opened on its module. `zoom` flies the map to it. */
  async select(
    m: ToolkitModule,
    id: string,
    opts: { zoom?: boolean; showLayer?: boolean } = {},
  ): Promise<void> {
    const c = ctx;
    if (!c) return;
    const rec = (await toolkit.records(m)).find((r) => r.id === id);
    if (!rec) return;
    if (opts.showLayer && m.layer && !c.store.get().layers.some((l) => l.id === m.layer)) {
      const layerId = m.layer;
      c.store.update((s) => addLayer(s, (i) => c.config.layers.get(i), layerId));
    }
    selection = { moduleId: m.id, id };
    chartOpen = Boolean(m.series);
    module = m.id;
    outline = { key: "", state: "off" };
    const o = toolkitOverlay(c.map);
    o.showExtent(null);
    o.select([rec.lon, rec.lat]);
    if (opts.zoom) o.flyTo([rec.lon, rec.lat], 9);
    emit();
  },

  clear(): void {
    selection = null;
    chartOpen = false;
    outline = { key: "", state: "off" };
    if (ctx) {
      const o = toolkitOverlay(ctx.map);
      o.select(null);
      o.showExtent(null);
    }
    emit();
  },

  /** Show or hide the selected record's extent outline (fetched from the module's `extent.url`). */
  async toggleOutline(m: ToolkitModule): Promise<void> {
    if (!ctx || !selection || !m.extent) return;
    const o = toolkitOverlay(ctx.map);
    const key = `${m.id}/${selection.id}`;
    if (outline.key === key && (outline.state === "on" || outline.state === "loading")) {
      outline = { key, state: "off" };
      o.showExtent(null);
      emit();
      return;
    }
    outline = { key, state: "loading" };
    emit();
    try {
      const res = await fetch(fillTemplate(m.extent.url, { id: selection.id }));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const paths = parsePaths(await res.json());
      if (paths.length === 0) throw new Error("no outline");
      if (outline.key !== key) return;
      outline = { key, state: "on" };
      o.showExtent(paths as LonLat[][], { stroke: m.extent.stroke, strokeWidth: m.extent.strokeWidth });
    } catch {
      if (outline.key === key) outline = { key, state: "error" };
    }
    emit();
  },

  toggleLayer(id: string): void {
    const c = ctx;
    c?.store.update((s) => toggleLayer(s, (i) => c.config.layers.get(i), id));
  },
};

let bound = false;

/** Wire map clicks to the toolkit. Safe to call twice; does nothing when the config has no toolkit. */
export function bindToolkit(c: AppContext): void {
  ctx = c;
  if (bound || !c.config.toolkit) return;
  bound = true;
  onRecordPick(c.map, (r) => {
    const m = c.config.toolkit?.modules.find((x) => x.type === "points" && x.layer === r.layerId);
    if (!m) return;
    void toolkit.select(m, r.id);
  });
}
