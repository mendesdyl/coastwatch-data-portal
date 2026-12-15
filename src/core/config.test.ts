import { describe, expect, it } from "vitest";
import { buildConfig, isCorsHost, legacyIndex, loadConfig, resolveTree, treeLayerIds } from "./config";
import type { AppConfig, LayerConfig } from "./types";

const app = {
  hosts: { "www.star.nesdis.noaa.gov": { cors: true }, "coastwatch.noaa.gov": { cors: false } },
  layerFiles: ["layers/a.json"],
} as unknown as AppConfig;
const layer = (id: string, legacyId?: string): LayerConfig => ({
  id,
  title: id,
  group: "g",
  kind: "data",
  status: "active",
  source: { type: "geojson", url: "u" },
  ...(legacyId ? { legacyId } : {}),
});

describe("config", () => {
  it("loads app, tree, palettes and every layer file", async () => {
    const files: Record<string, unknown> = {
      "/base/config/app.json": app,
      "/base/config/layertree.json": { groups: [{ id: "g", title: "G", layers: ["x"] }] },
      "/base/config/palettes.json": { palettes: [] },
      "/base/config/layers/a.json": { layers: [layer("x", "oldX")] },
    };
    const cfg = await loadConfig("/base", async (u) => files[u]);
    expect([...cfg.layers.keys()]).toEqual(["x"]);
    expect(legacyIndex(cfg).get("oldX")).toBe("x");
  });
  it("loads the L1/L2 search options when app.json names a file", async () => {
    const l2 = { cgi: { search: "https://x/s", footprint: "https://x/k" }, pageSize: 5, spacecraft: [] };
    const files: Record<string, unknown> = {
      "/b/config/app.json": { ...app, l2searchFile: "l2search.json", layerFiles: [] },
      "/b/config/layertree.json": { groups: [] },
      "/b/config/palettes.json": { palettes: [] },
      "/b/config/l2search.json": l2,
    };
    expect((await loadConfig("/b", async (u) => files[u])).l2search).toEqual(l2);
  });
  it("loads the tour and notices when app.json names files", async () => {
    const tour = { prompt: { text: "t", button: "b", dismiss: "d" }, steps: [] };
    const notices = { notices: [] };
    const files: Record<string, unknown> = {
      "/b/config/app.json": { ...app, tourFile: "tour.json", noticesFile: "notices.json", layerFiles: [] },
      "/b/config/layertree.json": { groups: [] },
      "/b/config/palettes.json": { palettes: [] },
      "/b/config/tour.json": tour,
      "/b/config/notices.json": notices,
    };
    const c = await loadConfig("/b", async (u) => files[u]);
    expect(c.tour).toEqual(tour);
    expect(c.notices).toEqual(notices);
  });
  it("loads the My data options when app.json names a file", async () => {
    const ud = { limits: {}, marker: {}, colors: [], icons: [] };
    const files: Record<string, unknown> = {
      "/b/config/app.json": { ...app, userDataFile: "userdata.json", layerFiles: [] },
      "/b/config/layertree.json": { groups: [] },
      "/b/config/palettes.json": { palettes: [] },
      "/b/config/userdata.json": ud,
    };
    expect((await loadConfig("/b", async (u) => files[u])).userData).toEqual(ud);
  });
  it("rejects duplicate ids", () => {
    expect(() => buildConfig(app, [layer("x"), layer("x")], [], [])).toThrow(/Duplicate/);
  });
  it("only allows crossOrigin on hosts marked CORS", () => {
    expect(isCorsHost(app, "https://www.star.nesdis.noaa.gov/a.png")).toBe(true);
    expect(isCorsHost(app, "https://coastwatch.noaa.gov/thredds/wms")).toBe(false);
    expect(isCorsHost(app, "https://unknown.example/x")).toBe(false);
    expect(isCorsHost(app, "not a url")).toBe(false);
  });
  it("flattens tree layer ids in order", () => {
    expect(
      treeLayerIds([
        { id: "a", title: "A", layers: ["1"], children: [{ id: "b", title: "B", layers: ["2"] }] },
      ]),
    ).toEqual(["1", "2"]);
  });

  it("expands include by group and kind, keeping explicit ids first, and prunes empty groups", () => {
    const list = [
      layer("a"),
      layer("b"),
      { ...layer("c"), group: "other" },
      { ...layer("d"), kind: "imagery" as const },
    ];
    const tree = resolveTree(
      [
        { id: "g", title: "G", layers: ["b"], include: { group: "g", kind: "data" } },
        { id: "empty", title: "E", include: { group: "none" } },
        { id: "parent", title: "P", children: [{ id: "o", title: "O", include: { group: "other" } }] },
      ],
      list,
    );
    expect(tree.map((n) => n.id)).toEqual(["g", "parent"]);
    expect(tree[0]!.layers).toEqual(["b", "a"]);
    expect(tree[1]!.children![0]!.layers).toEqual(["c"]);
    expect("include" in tree[0]!).toBe(false);
  });
});
