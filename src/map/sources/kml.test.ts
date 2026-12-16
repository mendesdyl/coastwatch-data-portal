// @vitest-environment happy-dom
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import app from "../../../public/config/app.json";
import swaths from "../../../public/config/layers/swaths.json";
import reference from "../../../public/config/layers/reference.json";
import gridded from "../../../public/config/layers/gridded.json";
import type { AppConfig, AppState, LayerConfig, LayerInstance } from "../../core/types";
import { getLayerFactory, type LayerContext } from "../registry";
import "./index";
import { kmlUnavailable } from "./kml";

const KML = `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><Point><coordinates>-70,40</coordinates></Point></Placemark></Document></kml>`;
const appCfg = app as unknown as AppConfig;
const all = [...swaths.layers, ...reference.layers, ...gridded.layers] as unknown as LayerConfig[];
const kmlLayers = all.filter((l) => l.source.type === "kml");
const find = (id: string) => all.find((l) => l.id === id)!;
const ctx = (): LayerContext =>
  ({
    app: appCfg,
    status: vi.fn(),
    clearStatus: vi.fn(),
    snapshots: { url: (f: string) => `http://localhost/snapshots/${f}` },
  }) as never;
const st = (date: string) => ({ date, time: null }) as unknown as AppState;
const mk = (id: string): LayerInstance => ({ uid: `u-${id}`, id, opacity: 1, visible: true });
const features = (h: { layer: unknown }) =>
  (h.layer as import("ol/layer/Vector").default).getSource()!.getFeatures().length;
const settle = () => new Promise((r) => setTimeout(r, 20));
// The loaders import the parser on demand; load it once up front so a busy machine (parallel test
// runs) doesn't turn that first import into a timing failure. Positive checks also wait for the result.
beforeAll(async () => {
  await import("./vectorParse");
});

function mockFetch(handler: (url: string) => Response) {
  const urls: string[] = [];
  vi.stubGlobal("fetch", (url: string) => {
    urls.push(url);
    return Promise.resolve(handler(url));
  });
  return urls;
}
afterEach(() => vi.unstubAllGlobals());

describe("kml factory", () => {
  it("is registered", () => expect(getLayerFactory("kml")).toBeTypeOf("function"));

  it("requests the URL for the selected date, and again when the date changes", async () => {
    const urls = mockFetch(() => new Response(KML));
    const cfg = find("swath-l1n20viirs");
    const h = getLayerFactory("kml")!(cfg, mk(cfg.id), st("2026-12-10"), ctx());
    await vi.waitFor(() => expect(features(h)).toBe(1));
    expect(urls).toEqual(["https://www.star.nesdis.noaa.gov/socd/coastwatch/viirs/KML/20261210_N20.kml"]);
    h.update(mk(cfg.id), st("2026-12-09"));
    await vi.waitFor(() => expect(urls[1]).toContain("20261209_N20.kml"));
    h.update(mk(cfg.id), st("2026-12-09"));
    expect(urls).toHaveLength(2); // same date: no new request
  });

  it("a date-pinned instance keeps its own date", async () => {
    const urls = mockFetch(() => new Response(KML));
    const cfg = find("swath-l1n20viirs");
    const h = getLayerFactory("kml")!(cfg, { ...mk(cfg.id), date: "2026-11-01" }, st("2026-12-10"), ctx());
    await settle();
    expect(urls[0]).toContain("20261101_N20.kml");
    h.update({ ...mk(cfg.id), date: "2026-11-01" }, st("2026-12-05"));
    expect(urls).toHaveLength(1);
  });

  it("unzips KMZ overlays", async () => {
    mockFetch(() => new Response(zipSync({ "20261210_jason3.kml": strToU8(KML) })));
    const cfg = find("swath-jason3");
    const h = getLayerFactory("kml")!(cfg, mk(cfg.id), st("2026-12-10"), ctx());
    await vi.waitFor(() => expect(features(h)).toBe(1));
  });

  it("reports a missing day instead of showing the previous day's file", async () => {
    mockFetch((u) => (u.includes("20261210") ? new Response(KML) : new Response("nope", { status: 404 })));
    const c = ctx();
    const cfg = find("swath-l1n20viirs");
    const h = getLayerFactory("kml")!(cfg, mk(cfg.id), st("2026-12-10"), c);
    await settle();
    h.update(mk(cfg.id), st("2026-12-09"));
    await vi.waitFor(() =>
      expect(c.status).toHaveBeenCalledWith(
        expect.objectContaining({ level: "error", text: expect.stringContaining("no file for 2026-12-09") }),
      ),
    );
    expect(features(h)).toBe(0);
  });

  it("loads a static reference KMZ once, whatever the date", async () => {
    const urls = mockFetch(() => new Response(zipSync({ "doc.kml": strToU8(KML) })));
    const cfg = find("ref-lme");
    const h = getLayerFactory("kml")!(cfg, mk(cfg.id), st("2026-12-10"), ctx());
    await settle();
    h.update(mk(cfg.id), st("2026-12-01"));
    expect(urls).toEqual([(cfg.source as { url: string }).url]);
  });

  it("never fetches a host that is not CORS-enabled and has no snapshot", () => {
    const urls = mockFetch(() => new Response(KML));
    const cfg = {
      ...find("ref-moby"),
      source: { type: "kml", url: "https://www.ndbc.noaa.gov/x.kml", format: "kml" },
    } as LayerConfig;
    const c = ctx();
    getLayerFactory("kml")!(cfg, mk("x"), st("2026-12-10"), c);
    expect(urls).toEqual([]);
    expect(c.status).toHaveBeenCalledWith(expect.objectContaining({ level: "error" }));
  });

  it("reads a non-CORS feed from its snapshot", async () => {
    const urls = mockFetch(() => new Response(KML));
    const cfg = {
      ...find("ref-moby"),
      source: { type: "kml", url: "https://www.ndbc.noaa.gov/x.kml", format: "kml", snapshot: "ndbc.kml" },
    } as LayerConfig;
    getLayerFactory("kml")!(cfg, mk("x"), st("2026-12-10"), ctx());
    await settle();
    expect(urls).toEqual(["http://localhost/snapshots/ndbc.kml"]);
  });

  it("every configured KML layer is on a CORS-enabled host (or has a snapshot)", () => {
    expect(kmlLayers.length).toBeGreaterThanOrEqual(30);
    for (const l of kmlLayers) expect(kmlUnavailable(l as never, appCfg), l.id).toBeNull();
  });

  it("builds every KML layer for a date without throwing", () => {
    mockFetch(() => new Response(KML));
    for (const l of kmlLayers) {
      const h = getLayerFactory("kml")!(l, mk(l.id), st("2026-12-10"), ctx());
      h.dispose?.();
    }
  });
});
