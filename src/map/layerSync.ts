// Keeps OpenLayers layers in step with state.layers: creates, updates, reorders and disposes
// handles, and applies opacity/visibility/z-index uniformly.
import type LayerGroup from "ol/layer/Group";
import type { Store } from "../core/store";
import type { AppState, Config, LayerInstance } from "../core/types";
import { getLayerFactory, type LayerContext, type LayerHandle } from "./registry";

interface Entry {
  handle: LayerHandle;
  inst: LayerInstance;
}

/** z-index base for data layers; basemap sits below, labels and drawings above. */
export const Z_DATA = 100;

export function syncLayers(
  group: LayerGroup,
  store: Store<AppState>,
  config: Config,
  ctx: LayerContext,
): () => void {
  const entries = new Map<string, Entry>();

  const apply = (state: AppState, prev: AppState | null) => {
    const timeChanged = !prev || prev.date !== state.date || prev.time !== state.time;
    const seen = new Set<string>();
    state.layers.forEach((inst, i) => {
      seen.add(inst.uid);
      const cfg = config.layers.get(inst.id);
      if (!cfg) return;
      let entry = entries.get(inst.uid);
      if (!entry) {
        const factory = getLayerFactory(cfg.source.type);
        if (!factory) {
          ctx.status({
            level: "error",
            text: `${cfg.title}: no renderer for "${cfg.source.type}" yet`,
            uid: inst.uid,
          });
          return;
        }
        try {
          const handle = factory(cfg, inst, state, ctx);
          entry = { handle, inst };
          entries.set(inst.uid, entry);
          // Companions first: at equal z-index they render before `layer` (it may read their canvas).
          for (const c of handle.companions ?? []) group.getLayers().push(c);
          group.getLayers().push(handle.layer);
        } catch (e) {
          ctx.status({ level: "error", text: `${cfg.title}: ${(e as Error).message}`, uid: inst.uid });
          return;
        }
      } else if (entry.inst !== inst || (timeChanged && !inst.date)) {
        entry.handle.update(inst, state);
        entry.inst = inst;
      }
      const l = entry.handle.layer;
      l.setOpacity(inst.opacity);
      l.setVisible(inst.visible);
      l.setZIndex(Z_DATA + i);
      for (const c of entry.handle.companions ?? []) c.setZIndex(Z_DATA + i);
      l.set("uid", inst.uid);
    });
    for (const [uid, entry] of entries) {
      if (seen.has(uid)) continue;
      group.getLayers().remove(entry.handle.layer);
      for (const c of entry.handle.companions ?? []) group.getLayers().remove(c);
      entry.handle.dispose?.();
      entries.delete(uid);
    }
  };

  apply(store.get(), null);
  return store.subscribe((next, prev) => {
    if (next.layers !== prev.layers || next.date !== prev.date || next.time !== prev.time) apply(next, prev);
  });
}
