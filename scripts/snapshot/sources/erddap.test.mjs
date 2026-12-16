import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { erddapSource } from "./erddap.mjs";

const sample = readFileSync(new URL("../fixtures/allDatasets.sample.csv", import.meta.url), "utf8");
const CW = "https://coastwatch.noaa.gov/erddap/";
const AOML = "https://cwcgom.aoml.noaa.gov/erddap/";
const layers = [
  { data: { timeseries: `${CW}griddap/noaacrwhotspotDaily.json?hotspot` } },
  { data: { erddapSubset: `${AOML}griddap/noaa_aoml_seascapes_8day?CLASS` } },
];

/** Runs the source over an in-memory server (`pages`: URL → body, or an Error to throw). */
async function run(pages, prev = null) {
  const requests = [];
  let result;
  let error;
  const ctx = {
    configLayers: layers,
    erddapBase: `${CW}griddap/`,
    store: { readJson: async () => prev },
    http: {
      text: async (url) => {
        requests.push(url);
        const p = pages[url];
        if (p instanceof Error) throw p;
        return p ?? null;
      },
    },
    attempt: async (_file, job) => {
      try {
        result = await job();
      } catch (e) {
        error = e;
      }
    },
  };
  await erddapSource.run(ctx);
  return { result, error, requests };
}
const url = (root) => `${root}tabledap/allDatasets.csv?datasetID,maxTime,timeSpacing`;

describe("erddap source", () => {
  it("makes one request per server and keeps only the datasets the layers use", async () => {
    const { result, requests } = await run({ [url(CW)]: sample, [url(AOML)]: sample });
    expect(requests).toEqual([url(CW), url(AOML)]);
    expect(result.body).toEqual({
      datasets: {
        noaa_aoml_seascapes_8day: { maxTime: "2026-06-26T12:00:00Z", timeSpacing: 691676 },
        noaacrwhotspotDaily: { maxTime: "2026-12-11T12:00:00Z", timeSpacing: 86400 },
      },
    });
    expect(result.note).toBe("2 datasets from 2/2 servers");
  });
  it("keeps a failing server's previous entries and says so", async () => {
    const prev = { datasets: { noaa_aoml_seascapes_8day: { maxTime: "2026-06-18T12:00:00Z" } } };
    const { result } = await run({ [url(CW)]: sample, [url(AOML)]: new Error("timeout") }, prev);
    expect(result.body.datasets.noaa_aoml_seascapes_8day).toEqual(prev.datasets.noaa_aoml_seascapes_8day);
    expect(result.note).toContain("1 kept from the last run");
    expect(result.note).toContain("cwcgom.aoml.noaa.gov: timeout");
  });
  it("fails (so the old file stays) when every server fails", async () => {
    const { result, error } = await run({ [url(CW)]: "<html>502 Proxy Error</html>" });
    expect(result).toBeUndefined();
    expect(error.message).toMatch(
      /coastwatch\.noaa\.gov: not an allDatasets table; cwcgom\.aoml\.noaa\.gov: HTTP error/,
    );
  });
});
