// The real tile trackers feeding a ChainRun: tiles cancelled for leaving the view are not failures.
import type TileSource from "ol/source/Tile";
import type Tile from "ol/Tile";
import { describe, expect, it, vi } from "vitest";
import app from "../../public/config/app.json";
import gridded from "../../public/config/layers/gridded.json";
import type { AppConfig, AppState, LayerConfig, LayerInstance } from "../core/types";
import { getLayerFactory, type LayerContext } from "./registry";
import "./sources/index";

vi.mock("./tileFocus", () => ({ focusTiles: () => () => {}, wasCancelled: () => true }));

const thredds = (gridded.layers as unknown as LayerConfig[]).find((l) => l.id === "sla")!;
const xyz = {
  id: "x",
  title: "X",
  source: {
    type: "xyz-time",
    url: "https://x.test/{z}/{x}/{y}.png",
    projection: "EPSG:3857",
    tileSize: 256,
    minZoom: 0,
    maxZoom: 5,
  },
} as unknown as LayerConfig;

describe.each([thredds, xyz])("cancelled tiles ($source.type)", (cfg) => {
  it("are asked for, never reported as failed, and leave nothing pending", () => {
    const health = vi.fn();
    const clearStatus = vi.fn();
    const status = vi.fn();
    const ctx = { app: app as unknown as AppConfig, status, clearStatus, health } as unknown as LayerContext;
    const inst: LayerInstance = { uid: "u", id: cfg.id, opacity: 1, visible: true };
    const h = getLayerFactory(cfg.source.type)!(
      cfg,
      inst,
      { date: "2026-12-01", time: null } as AppState,
      ctx,
    );
    const source = (h.layer as unknown as { getSource(): TileSource }).getSource();
    const tiles = [{}, {}, {}, {}] as Tile[];
    for (const tile of tiles) source.dispatchEvent({ type: "tileloadstart", tile } as never);
    for (const tile of tiles) source.dispatchEvent({ type: "tileloaderror", tile } as never);
    expect(health.mock.calls.map((c) => c[1])).toEqual(["request", "request", "request", "request"]);
    expect(clearStatus).toHaveBeenCalledWith("u");
    expect(status.mock.calls.every((c) => c[0].level === "busy")).toBe(true);
    h.dispose?.();
  });
});
