import { describe, expect, it } from "vitest";
import { layerCoverage } from "../core/coverage";
import type { Config, LayerConfig } from "../core/types";
import { sourceOptions, sourceReason } from "./sourceChoice";

const service = (id: string, shortName: string, speed?: number) =>
  [id, { id, name: shortName, shortName, url: "https://x.test/", ...(speed ? { speed } : {}) }] as const;
const config = {
  app: { hosts: {} },
  services: new Map([service("own", "NOAA"), service("gibs", "GIBS", 1), service("cmems", "Copernicus", 2)]),
} as unknown as Pick<Config, "app" | "services">;

const fb = (id: string, start: string) => ({ service: id, product: "p", source: {}, start });
const cfg = {
  id: "a",
  title: "Alpha",
  status: "active",
  service: "own",
  source: {},
  fallbacks: [fb("gibs", "2002-06-01"), fb("cmems", "2024-01-17"), fb("cmems", "1981-10-01")],
} as unknown as LayerConfig;
const coverage = (date: string) => layerCoverage(cfg, {}, date);

describe("sourceOptions", () => {
  it("lists each service once, marks the fast one and the ones without the day", () => {
    expect(sourceOptions(config, cfg, coverage("2026-01-01"), "2026-01-01")).toEqual([
      { id: "own", label: "NOAA" },
      { id: "gibs", label: "GIBS (fast)" },
      { id: "cmems", label: "Copernicus" },
    ]);
    expect(sourceOptions(config, cfg, coverage("1990-01-01"), "1990-01-01")[1]).toEqual({
      id: "gibs",
      label: "GIBS (fast) (no data for this date)",
    });
  });
});

describe("sourceReason", () => {
  const why = (index: number, extra: { provider?: string; prefer?: "fastest"; date?: string } = {}) => {
    const date = extra.date ?? "2026-01-01";
    return sourceReason(config, cfg, coverage(date), { ...extra, index, date });
  };

  it("says nothing for the usual source", () => expect(why(0)).toBeNull());

  it("tells a failure of the usual server from the other reasons", () => {
    expect(why(1)).toEqual({ kind: "failed", name: "NOAA" });
    expect(why(1, { provider: "gibs" })).toEqual({ kind: "chosen" });
    expect(why(3, { provider: "cmems" })).toEqual({ kind: "chosen" });
    expect(why(0, { provider: "gibs" })).toEqual({ kind: "failed", name: "GIBS" });
    expect(why(0, { provider: "gibs", date: "1990-01-01" })).toEqual({ kind: "no-date", name: "GIBS" });
  });

  it("explains fastest first, and a failure of the fastest", () => {
    expect(why(1, { prefer: "fastest" })).toEqual({ kind: "fastest" });
    expect(why(2, { prefer: "fastest" })).toEqual({ kind: "failed", name: "GIBS" });
    expect(why(0, { prefer: "fastest" })).toBeNull();
  });
});
