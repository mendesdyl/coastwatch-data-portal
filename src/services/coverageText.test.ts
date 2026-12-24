import { describe, expect, it } from "vitest";
import { layerCoverage, type CoverageFacts } from "../core/coverage";
import type { Config, LayerConfig } from "../core/types";
import { contactMail } from "./contactMail";
import { finding, serviceLines, tagText, whyNoData } from "./coverageText";

const config = {
  app: { hosts: { "noaa.example": { service: "own" } } },
  services: new Map([
    ["own", { id: "own", name: "NOAA data server", shortName: "NOAA THREDDS", url: "https://noaa.example/" }],
    [
      "nnvl",
      { id: "nnvl", name: "NNVL image service", shortName: "NOAA NNVL", url: "https://nnvl.example/" },
    ],
    ["gibs", { id: "gibs", name: "NASA GIBS", url: "https://gibs.example/" }],
  ]),
} as unknown as Pick<Config, "app" | "services">;
const nnvl = {
  service: "nnvl",
  product: "Weekly heat potential",
  source: { type: "arcgis-image", url: "https://nnvl.example/T/ImageServer/exportImage" },
  start: "1993-01-04",
  end: "2026-09-06",
};
const layer = (over: object = {}) =>
  ({
    id: "heat",
    title: "Heat content",
    status: "active",
    source: { type: "thredds-wms", base: "https://noaa.example/thredds/wms/OHC/" },
    ...over,
  }) as unknown as LayerConfig;
const own = { start: "2024-01-15", latest: "2026-12-13" };
const down = { state: "removed", detail: "HTTP 404", since: "2026-12-16" } as const;
const say = (l: LayerConfig, facts: CoverageFacts, date = "2026-12-22") =>
  finding(config, l, layerCoverage(l, facts, date), date);

describe("finding", () => {
  it("names the service that is out and the backup that is left", () => {
    expect(say(layer({ fallbacks: [nnvl] }), { down })).toBe(
      "NOAA THREDDS is unavailable for this layer at the moment. Only the backup NOAA NNVL has data. No data for 22 Dec 2026.",
    );
    const two = layer({ fallbacks: [nnvl, { ...nnvl, service: "gibs" }] });
    expect(say(two, { down }, "2020-01-01")).toBe(
      "NOAA THREDDS is unavailable for this layer at the moment. Only the backups NOAA NNVL and NASA GIBS have data.",
    );
  });
  it("only mentions the day when every service works", () => {
    expect(say(layer(), { own })).toBe("No data for 22 Dec 2026.");
    expect(say(layer({ status: "ended" }), { own }, "2026-12-01")).toBe("This product has ended.");
  });
  it("says when nothing is left", () => {
    expect(say(layer(), { down })).toBe(
      "NOAA THREDDS is unavailable for this layer at the moment, and no other service has its data.",
    );
  });
});

describe("tagText", () => {
  const tag = (l: LayerConfig, facts: CoverageFacts) => tagText(l, layerCoverage(l, facts, "2026-12-22"));
  it("writes the range with 'to'", () => {
    expect(tag(layer(), { own })).toEqual({
      text: "2024-01-15 to 2026-12-13",
      label: "Dates with data: 2024-01-15 to 2026-12-13",
    });
  });
  it("tells a screen reader that the product ended, and names a layer without data", () => {
    expect(tag(layer({ status: "ended" }), { own }).label).toBe(
      "Product ended. Dates with data: 2024-01-15 to 2026-12-13",
    );
    expect(tag(layer({ status: "ended" }), {})).toEqual({ text: "Ended", label: "Product ended" });
    expect(tag(layer(), { down }).text).toBe("No data available");
  });
});

describe("serviceLines", () => {
  it("lists every service with its dates and whether it has the day", () => {
    const l = layer({ fallbacks: [nnvl] });
    expect(serviceLines(config, l, layerCoverage(l, { down }, "2026-09-01"), "2026-09-01")).toEqual([
      { index: 0, name: "NOAA THREDDS", dates: "Unavailable at the last check", down: true, covers: false },
      {
        index: 1,
        name: "NOAA NNVL",
        product: "Weekly heat potential",
        dates: "1993-01-04 to 2026-09-06",
        down: false,
        covers: true,
      },
    ]);
  });
});

describe("whyNoData", () => {
  const why = (state: "removed" | "empty" | "error", detail?: string) => {
    const l = layer();
    const d = { state, since: "2026-12-16", ...(detail ? { detail } : {}) };
    return whyNoData(config, l, layerCoverage(l, { down: d }, "2026-12-22"));
  };
  it("says what the server answered and since when", () => {
    expect(why("removed", "HTTP 404")[0]).toBe(
      'NOAA THREDDS no longer has this layer\'s folder: it answers "not found" (HTTP 404). The site first saw this on 16 Dec 2026.',
    );
    expect(why("error", "HTTP 500")[0]).toContain("answers every request for a map with an error (HTTP 500)");
    expect(why("empty")[0]).toContain("no data files in it");
  });
  it("explains the red icon and that it can recover", () => {
    const text = why("removed").join(" ");
    expect(text).toContain("icon is red");
    expect(text).toContain("returns to normal");
  });
});

describe("contactMail", () => {
  const contact = {
    name: "NOAA CoastWatch",
    email: "help@noaa.example",
    url: "https://noaa.example/contact",
  };
  it("fills in what the help desk asks for, safely encoded", () => {
    const href = contactMail(contact, {
      title: "Heat & salt? (Atlantic)",
      layerId: "heat",
      date: "22 Dec 2026",
      fileUrl: "https://noaa.example/thredds/wms/OHC/2026/ohc_2026_356.nc",
      finding: "No data for 22 Dec 2026.",
      dates: ["NOAA NNVL: 1993-01-04 to 2026-09-06"],
      pageUrl: "https://site.example/?layers=heat&date=2026-12-22",
    });
    expect(
      href.startsWith("mailto:help@noaa.example?subject=Data%20availability%3A%20Heat%20%26%20salt"),
    ).toBe(true);
    const q = new URLSearchParams(href.slice(href.indexOf("?") + 1));
    const body = q.get("body")!;
    expect(body).toContain("Layer: Heat & salt? (Atlantic) (heat)\r\n");
    expect(body).toContain("File name: ohc_2026_356.nc\r\n");
    expect(body).toContain("Data found elsewhere: NOAA NNVL: 1993-01-04 to 2026-09-06\r\n");
    expect(body).toContain("Page: https://site.example/?layers=heat&date=2026-12-22\r\n");
  });
  it("leaves out the file lines when the layer has no file for the day", () => {
    const href = contactMail(contact, { title: "A", layerId: "a", date: "d", finding: "f", pageUrl: "p" });
    expect(decodeURIComponent(href)).not.toContain("File");
  });
});
