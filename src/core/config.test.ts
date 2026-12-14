import { describe, expect, it } from "vitest";
import { buildConfig, isCorsHost, legacyIndex, loadConfig, treeLayerIds } from "./config";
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
});
