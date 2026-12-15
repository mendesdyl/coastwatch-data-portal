import { beforeEach, describe, expect, it } from "vitest";
import type { UserFeature, UserFeatureCollection } from "./userData";
import { createUserData, loadLayers, selectForStorage, STORAGE_KEY, type UserLayer } from "./userDataStore";

const fc = (n: number): UserFeatureCollection => ({
  type: "FeatureCollection",
  features: Array.from({ length: n }, (_, i) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [i, i] },
    properties: { i },
  })),
});

function fakeStorage() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("user data store", () => {
  let st: ReturnType<typeof fakeStorage>;
  beforeEach(() => {
    st = fakeStorage();
  });

  it("adds, hides, removes and clears, saving each change", () => {
    const ud = createUserData(st, 1e6);
    const a = ud.add({ title: "a.csv", kind: "geojson", data: fc(2) });
    const b = ud.add({ title: "svc", kind: "arcgis-tiles", url: "https://h/MapServer" });
    expect(ud.store.get().layers.map((l) => l.title)).toEqual(["a.csv", "svc"]);
    ud.setVisible(a.id, false);
    expect(JSON.parse(st.m.get(STORAGE_KEY)!).layers[0].visible).toBe(false);
    ud.remove(b.id);
    expect(ud.store.get().layers).toHaveLength(1);
    ud.clear();
    expect(st.m.has(STORAGE_KEY)).toBe(false);
  });

  it("survives a reload", () => {
    const ud = createUserData(st, 1e6);
    ud.add({ title: "a", kind: "geojson", data: fc(1) });
    ud.addDrawn({
      type: "Feature",
      geometry: { type: "Point", coordinates: [1, 2] },
      properties: { kind: "point" },
    });
    const again = createUserData(st, 1e6);
    expect(again.store.get().layers.map((l) => l.title)).toEqual(["a", "My drawing"]);
  });

  it("collects drawn features in one layer and removes one at a time", () => {
    const ud = createUserData(st, 1e6);
    const p: Omit<UserFeature, "id"> = {
      type: "Feature",
      geometry: { type: "Point", coordinates: [1, 2] },
      properties: {},
    };
    const id1 = ud.addDrawn(p);
    const id2 = ud.addDrawn(p);
    expect(ud.store.get().layers).toHaveLength(1);
    expect(ud.store.get().layers[0]?.data?.features).toHaveLength(2);
    ud.removeFeature(id1);
    expect(ud.store.get().layers[0]?.data?.features.map((f) => f.id)).toEqual([id2]);
    ud.removeFeature(id2);
    expect(ud.store.get().layers).toHaveLength(0);
  });

  it("flags layers that do not fit in storage and keeps working", () => {
    const ud = createUserData(st, 600);
    ud.add({ title: "small", kind: "geojson", data: fc(1) });
    ud.add({ title: "big", kind: "geojson", data: fc(200) });
    const layers = ud.store.get().layers;
    expect(layers.find((l) => l.title === "big")?.notSaved).toBe(true);
    expect(layers.find((l) => l.title === "small")?.notSaved).toBeFalsy();
    expect(loadLayers(st).map((l) => l.title)).toEqual(["small"]);
  });

  it("survives a storage that throws", () => {
    const bad = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {},
    };
    const ud = createUserData(bad, 1e6);
    ud.add({ title: "a", kind: "geojson", data: fc(1) });
    expect(ud.store.get().layers).toHaveLength(1);
  });
});

describe("loadLayers and selectForStorage", () => {
  it("drops malformed entries and bad JSON", () => {
    const st = fakeStorage();
    st.setItem(
      STORAGE_KEY,
      JSON.stringify({
        layers: [
          { id: 1 },
          { id: "x", title: "t", kind: "nope" },
          { id: "ok", title: "t", kind: "arcgis-image", url: "https://h" },
        ],
      }),
    );
    expect(loadLayers(st).map((l) => l.id)).toEqual(["ok"]);
    st.setItem(STORAGE_KEY, "{oops");
    expect(loadLayers(st)).toEqual([]);
    expect(loadLayers(null)).toEqual([]);
  });
  it("saves the drawing first", () => {
    const l = (id: string, drawn = false): UserLayer => ({
      id,
      title: id,
      kind: "geojson",
      visible: true,
      drawn,
      data: fc(3),
    });
    const size = JSON.stringify(l("a")).length;
    const { keep, dropped } = selectForStorage([l("a"), l("d", true)], size + 5);
    expect(keep.map((x) => x.id)).toEqual(["d"]);
    expect(dropped).toEqual(["a"]);
  });
});
