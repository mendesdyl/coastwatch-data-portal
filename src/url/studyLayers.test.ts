import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildConfig, legacyIndex } from "../core/config";
import { addLayer, cloneAtDate, moveLayer } from "../core/actions";
import type { AppConfig, AppState, LayerConfig } from "../core/types";
import { decodeState, encodeState, type CodecContext } from "./codec";

const root = path.resolve(__dirname, "../..");
const json = (f: string) => JSON.parse(readFileSync(path.join(root, "public/config", f), "utf8"));
const app = json("app.json") as AppConfig;
const config = buildConfig(
  app,
  app.layerFiles.flatMap((f) => json(f).layers as LayerConfig[]),
  json("layertree.json").groups,
  json("palettes.json").palettes,
);
const ctx: CodecContext = { config, legacy: legacyIndex(config), today: "2026-12-14" };
const lookup = (id: string) => config.layers.get(id);
const base: AppState = {
  view: { center: [-68, 23], zoom: 3 },
  date: "2026-12-12",
  time: null,
  dateEnd: null,
  basemap: config.app.defaultBasemap,
  layers: [],
  selected: null,
};
const shape = (s: AppState) => s.layers.map((l) => `${l.id}@${l.date ?? "live"}`);

describe("study layers in the URL", () => {
  it("round-trips pinned clones of one product and their order", () => {
    let s = addLayer(base, lookup, "ghrsst-blended-ospo");
    s = cloneAtDate(s, s.layers[0]!.uid, "2026-12-01");
    s = cloneAtDate(s, s.layers[0]!.uid, "2026-11-01");
    s = moveLayer(s, s.layers[2]!.uid, 0);
    const q = encodeState(s, config);
    expect(q).toContain("d=2026-11-01");
    const back = decodeState(q, base, ctx);
    expect(shape(back)).toEqual(shape(s));
    expect(shape(back)).toEqual([
      "ghrsst-blended-ospo@2026-11-01",
      "ghrsst-blended-ospo@live",
      "ghrsst-blended-ospo@2026-12-01",
    ]);
  });

  it("clone keeps style and does not duplicate the same pinned date", () => {
    let s = addLayer(base, lookup, "ghrsst-blended-ospo", { opacity: 0.5, palette: "alg" });
    s = cloneAtDate(s, s.layers[0]!.uid, "2026-12-01");
    expect(s.layers[1]).toMatchObject({ opacity: 0.5, palette: "alg", date: "2026-12-01" });
    const again = cloneAtDate(s, s.layers[0]!.uid, "2026-12-01");
    expect(again.layers).toHaveLength(2);
    expect(again.selected).toBe(s.layers[1]!.uid);
  });
});
