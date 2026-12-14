// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../../../public/config/app.json";
import reference from "../../../public/config/layers/reference.json";
import type { AppConfig, AppState, LayerConfig, LayerInstance } from "../../core/types";
import { checkAvailability } from "../../services/availability";
import { getLayerFactory, type LayerContext } from "../registry";
import "./index";
import { MISSING } from "./snapshotVector";

const appCfg = app as unknown as AppConfig;
const snaps = reference.layers.filter((l) => l.source.type === "snapshot-vector") as unknown as LayerConfig[];
const ndbc = snaps.find((l) => l.id === "ref-ndbc")!;
const snapshots = { url: (f: string) => `http://localhost/snapshots/${f}` } as never;
const ctx = (): LayerContext => ({ app: appCfg, status: vi.fn(), clearStatus: vi.fn(), snapshots }) as never;
const mk = (id: string): LayerInstance => ({ uid: `u-${id}`, id, opacity: 1, visible: true });
const GEOJSON = JSON.stringify({
  type: "FeatureCollection",
  owners: ["Test owner"],
  features: [
    {
      type: "Feature",
      properties: { id: "46108", owner: 0 },
      geometry: { type: "Point", coordinates: [-70, 40] },
    },
  ],
});
afterEach(() => vi.unstubAllGlobals());

describe("snapshot-vector factory", () => {
  it("the three non-CORS feeds are snapshot layers and never name their origin as a fetch target", () => {
    expect(snaps.map((l) => l.id).sort()).toEqual(["ref-goes-fire", "ref-ndbc", "ref-storms"]);
  });

  it("loads the snapshot file, not the origin", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", (u: string) => {
      urls.push(u);
      return Promise.resolve(new Response(GEOJSON));
    });
    const c = ctx();
    const h = getLayerFactory("snapshot-vector")!(ndbc, mk(ndbc.id), {} as AppState, c);
    await new Promise((r) => setTimeout(r, 20));
    expect(urls).toEqual(["http://localhost/snapshots/ndbc-buoys.geojson"]);
    expect(
      (h.layer as unknown as { getSource(): import("ol/source/Vector").default }).getSource().getFeatures(),
    ).toHaveLength(1);
    expect(c.status).not.toHaveBeenCalledWith(expect.objectContaining({ level: "error" }));
  });

  it("says 'unavailable' when the snapshot is a 404", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("", { status: 404 })));
    const c = ctx();
    getLayerFactory("snapshot-vector")!(ndbc, mk(ndbc.id), {} as AppState, c);
    await new Promise((r) => setTimeout(r, 20));
    expect(c.status).toHaveBeenCalledWith(
      expect.objectContaining({ level: "error", text: expect.stringContaining("unavailable") }),
    );
  });

  it("treats an HTML fallback page as missing", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("<!doctype html><html></html>")));
    const c = ctx();
    getLayerFactory("snapshot-vector")!(ndbc, mk(ndbc.id), {} as AppState, c);
    await new Promise((r) => setTimeout(r, 20));
    expect(c.status).toHaveBeenCalledWith(expect.objectContaining({ level: "error" }));
  });

  it("availability check gives the layer list a reason, or null when the file exists", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("", { status: 404 })));
    expect(await checkAvailability(ndbc, { app: appCfg, snapshots })).toBe(MISSING);
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response("", { headers: { "content-type": "application/vnd.google-earth.kml+xml" } }),
      ),
    );
    expect(await checkAvailability(ndbc, { app: appCfg, snapshots })).toBeNull();
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response("", { headers: { "content-type": "text/html" } })),
    );
    expect(await checkAvailability(ndbc, { app: appCfg, snapshots })).toBe(MISSING);
  });
});
