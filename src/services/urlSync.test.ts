// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildConfig } from "../core/config";
import { createStore } from "../core/store";
import { addLayer, setDate, setView, updateLayer } from "../core/actions";
import type { AppConfig, AppState, LayerConfig } from "../core/types";
import { startUrlSync, stateFromUrl } from "./urlSync";

const root = path.resolve(__dirname, "../..");
const json = (f: string) => JSON.parse(readFileSync(path.join(root, "public/config", f), "utf8"));
const app = json("app.json") as AppConfig;
const config = buildConfig(
  app,
  app.layerFiles.flatMap((f) => json(f).layers as LayerConfig[]),
  [],
  [],
);
const lookup = (id: string) => config.layers.get(id);
const defaults: AppState = {
  view: { center: [-68, 23], zoom: 3 },
  date: "2026-12-12",
  time: null,
  dateEnd: null,
  basemap: app.defaultBasemap,
  layers: [],
  selected: null,
};

describe("url sync", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState(null, "", "/portal/");
  });
  afterEach(() => vi.useRealTimers());

  it("starts from defaults when the URL has no state, otherwise from the URL", () => {
    expect(stateFromUrl("", defaults, config)).toBe(defaults);
    const s = stateFromUrl(
      "?l=sla&d=2026-12-01",
      { ...defaults, layers: [{ uid: "x", id: "ghrsst-blended-ospo", opacity: 1, visible: true }] },
      config,
    );
    expect(s.layers.map((l) => l.id)).toEqual(["sla"]);
    expect(s.date).toBe("2026-12-01");
  });

  it("normalizes a legacy URL on start without adding history", () => {
    window.history.replaceState(null, "", "/portal/?layer1=SLAc&lat=10&lon=20&z=4&date=20261201");
    const len = window.history.length;
    const store = createStore(stateFromUrl(window.location.search, defaults, config));
    const stop = startUrlSync(store, config);
    expect(window.location.search).toBe("?v=20,10,4&d=2026-12-01&l=sla");
    expect(window.location.pathname).toBe("/portal/");
    expect(window.history.length).toBe(len);
    stop();
  });

  it("pushes for layer/date changes, replaces for view changes, debounced", () => {
    const store = createStore(defaults);
    const stop = startUrlSync(store, config, { delayMs: 250 });
    const len = window.history.length;
    store.update((s) => setView(s, { center: [1, 2], zoom: 4 }));
    vi.advanceTimersByTime(300);
    expect(window.location.search).toBe("?v=1,2,4&d=2026-12-12");
    expect(window.history.length).toBe(len);

    store.update((s) => addLayer(s, lookup, "sla"));
    const uid = store.get().layers[0]!.uid;
    for (let o = 90; o >= 50; o -= 10) store.update((s) => updateLayer(s, uid, { opacity: o / 100 }));
    vi.advanceTimersByTime(300);
    expect(window.location.search).toBe("?v=1,2,4&d=2026-12-12&l=sla:o=50");
    expect(window.history.length).toBe(len + 1);
    stop();
  });

  it("restores state on popstate, keeping uids of surviving layers", async () => {
    const store = createStore(defaults);
    const stop = startUrlSync(store, config, { delayMs: 0 });
    store.update((s) => addLayer(s, lookup, "sla"));
    vi.advanceTimersByTime(1);
    const slaUid = store.get().layers[0]!.uid;
    store.update((s) => setDate(addLayer(s, lookup, "ghrsst-blended-ospo"), "2026-12-01"));
    vi.advanceTimersByTime(1);
    expect(store.get().layers).toHaveLength(2);

    window.history.back();
    await vi.waitFor(() => expect(store.get().layers).toHaveLength(1));
    expect(store.get().layers[0]!.uid).toBe(slaUid);
    expect(store.get().date).toBe("2026-12-12");
    // Restoring must not write a new entry.
    vi.advanceTimersByTime(300);
    expect(window.location.search).toBe("?v=-68,23,3&d=2026-12-12&l=sla");
    stop();
  });
});
