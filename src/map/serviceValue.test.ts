import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppConfig, LayerConfig } from "../core/types";
import { fetchServiceValue, isServiceDrawn } from "./serviceValue";

const app = { hosts: { "wmts.example": { cors: true } } } as unknown as AppConfig;
const cfg = {
  id: "sst",
  title: "SST",
  style: { min: 271, max: 310, units: "Kelvin" },
  source: {
    type: "cmems-wmts",
    url: "https://wmts.example/tero",
    layer: "P/D/analysed_sst",
    maxZoom: 7,
    time: { code: "d", step: "P1D" },
  },
} as unknown as LayerConfig;

function ask(status: number, body: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response(body, { status }))),
  );
  if (!isServiceDrawn(cfg)) throw new Error("not a service layer");
  const signal = new AbortController().signal;
  return fetchServiceValue(app, cfg, {}, { date: "2026-12-13", time: null }, -53, 30, signal);
}

const exception = (locator: string) =>
  `<ExceptionReport><Exception exceptionCode="InvalidParameterValue" locator="${locator}">Invalid</Exception></ExceptionReport>`;

afterEach(() => vi.unstubAllGlobals());

describe("fetchServiceValue (Copernicus Marine)", () => {
  it("reads the number", async () => {
    const body = JSON.stringify({ features: [{ properties: { value: 298.25, units: "kelvin" } }] });
    expect(await ask(200, body)).toEqual({ value: 298.25 });
  });

  it("tells a date outside the product from a failure", async () => {
    expect(await ask(400, exception("time"))).toEqual({ value: null, noDate: true });
    await expect(ask(400, exception("layer"))).rejects.toThrow("HTTP 400");
    await expect(ask(500, "")).rejects.toThrow("HTTP 500");
  });
});
