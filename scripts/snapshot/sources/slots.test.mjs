import { describe, expect, it } from "vitest";
import { slotsSource } from "./slots.mjs";

const t10 = { code: "t", dir: "YYYY/JJJ/", file: "YYYYMMDDHHmm", fileBase: "<fbftag>00-X.nc", step: "PT10M" };
const mk = (id, status = "active") => ({
  id,
  status,
  source: { type: "thredds-wms", base: `https://h/thredds/wms/${id}/`, time: t10 },
});
const ds = (names) =>
  `<catalog>${names.map((n) => `<dataset name="${n}" urlPath="p/${n}"/>`).join("")}</catalog>`;
const goes = {
  id: "tc",
  status: "active",
  source: {
    type: "xyz-time",
    time: { code: "t", step: "PT10M" },
    latest: { listing: "https://o/GOES/", format: "YYYYDOYHHmm" },
  },
};

function run(layers, imageryLayers, pages, stored = {}) {
  const requests = [];
  let written;
  let error;
  const ctx = {
    layers,
    imageryLayers,
    today: "2026-12-15",
    slotDays: 2,
    log: () => {},
    expired: () => false,
    http: {
      text: async (url) => {
        requests.push(url);
        return pages[url] ?? null;
      },
    },
    store: { readJson: async (f) => stored[f] ?? null },
    attempt: async (_f, job) => {
      try {
        written = (await job()).body;
      } catch (e) {
        error = e.message;
      }
    },
  };
  return slotsSource.run(ctx).then(() => ({ out: written, error, requests }));
}

const C = "https://h/thredds/catalog/";
describe("slotsSource", () => {
  it("lists each day folder and records gaps and empty days", async () => {
    const { out, requests } = await run([mk("a")], [], {
      [`${C}a/2026/348/catalog.xml`]: ds([]),
      [`${C}a/2026/349/catalog.xml`]: ds([
        "20261215000000-X.nc",
        "20261215001000-X.nc",
        "20261215003000-X.nc",
      ]),
    });
    expect(out.days).toBe(2);
    expect(out.layers.a).toEqual({
      step: "PT10M",
      days: { "2026-12-14": "", "2026-12-15": "0000,0010,0030" },
    });
    expect(requests).toHaveLength(2);
  });

  it("reads slot-named folders from one listing", async () => {
    const { out, requests } = await run([], [goes], {
      "https://o/GOES/": `<a href="20263480010/">x</a><a href="20263492350/">x</a><a href="20263490000/">x</a>`,
    });
    expect(out.layers.tc.days).toEqual({ "2026-12-14": "0010", "2026-12-15": "0000,2350" });
    expect(requests).toEqual(["https://o/GOES/"]);
  });

  it("keeps the previous entry of a layer that cannot be listed", async () => {
    const keep = { step: "PT10M", days: { "2026-12-14": "0000" } };
    const { out } = await run(
      [mk("a"), mk("b")],
      [],
      { [`${C}a/2026/349/catalog.xml`]: ds(["20261215000000-X.nc"]) },
      { "slots.json": { layers: { b: keep } } },
    );
    expect(out.layers.b).toEqual(keep);
    expect(out.layers.a.days["2026-12-15"]).toBe("0000");
  });

  it("records a layer whose newest file is older than the window without listing", async () => {
    const { out, requests } = await run(
      [mk("e", "ended")],
      [],
      {},
      {
        "latest.json": { layers: { e: { latest: "2026-01-01" } } },
      },
    );
    expect(out.layers.e.days).toEqual({ "2026-12-14": "", "2026-12-15": "" });
    expect(requests).toHaveLength(0);
  });

  it("fails when nothing could be listed", async () => {
    const { error } = await run([mk("a")], [], {});
    expect(error).toMatch(/no layer listed/);
  });
});
