import { describe, expect, it } from "vitest";
import { latestSource } from "./gridded.mjs";

const dailyTime = { code: "d", dir: "YYYY/", file: "YYYYMMDD", fileBase: "<fbftag>_x.nc", step: "P1D" };
const mk = (id, status) => ({
  id,
  status,
  source: { type: "thredds-wms", base: `https://h/thredds/wms/${id}/`, time: dailyTime },
});
const ds = (names) =>
  `<catalog>${names.map((n) => `<dataset name="${n}" urlPath="p/${n}"/>`).join("")}</catalog>`;
const folders = (names) =>
  `<catalog>${names.map((n) => `<catalogRef xlink:href="${n}/catalog.xml" xlink:title="${n}"/>`).join("")}</catalog>`;

/** A source context over an in-memory server; `pages` maps URL → body. */
function run(layers, prev, pages) {
  const requests = [];
  let written;
  const ctx = {
    layers,
    imageryLayers: [],
    today: "2026-12-14",
    log: () => {},
    expired: () => false,
    http: {
      text: async (url) => {
        requests.push(url);
        return pages[url] ?? null;
      },
    },
    store: { readJson: async () => ({ layers: prev }) },
    attempt: async (_file, job) => {
      written = (await job()).body.layers;
    },
  };
  return latestSource.run(ctx).then(() => ({ out: written, requests }));
}
const C = "https://h/thredds/catalog/";
const pagesFor = (id) => ({
  [`${C}${id}/catalog.xml`]: folders(["2015", "2026"]),
  [`${C}${id}/2015/catalog.xml`]: ds(["20150310_x.nc"]),
  [`${C}${id}/2026/catalog.xml`]: ds(["20261210_x.nc"]),
});

describe("latest source: start dates", () => {
  it("records latest and start for an active layer", async () => {
    const { out } = await run([mk("a", "active")], {}, pagesFor("a"));
    expect(out.a).toEqual({ latest: "2026-12-10", start: "2015-03-10" });
  });
  it("keeps a recorded start without looking it up again", async () => {
    const { out, requests } = await run(
      [mk("a", "active")],
      { a: { latest: "2026-12-01", start: "2014-01-01" } },
      pagesFor("a"),
    );
    expect(out.a).toEqual({ latest: "2026-12-10", start: "2014-01-01" });
    expect(requests.some((u) => u.includes("/2015/"))).toBe(false);
  });
  it("backfills an ended layer that has an entry but no start, keeping its latest", async () => {
    const { out } = await run([mk("a", "ended")], { a: { latest: "2024-01-18" } }, pagesFor("a"));
    expect(out.a).toEqual({ latest: "2024-01-18", start: "2015-03-10" });
  });
  it("skips an ended layer that already has a start (no requests)", async () => {
    const prev = { a: { latest: "2024-01-18", start: "2020-04-30" } };
    const { out, requests } = await run([mk("a", "ended"), mk("b", "active")], prev, pagesFor("b"));
    expect(out.a).toEqual(prev.a);
    expect(requests.every((u) => !u.includes("/a/"))).toBe(true);
  });
  it("takes an aggregation's start from the first capabilities time, free of extra requests", async () => {
    const agg = {
      id: "g",
      status: "active",
      source: {
        type: "thredds-wms",
        base: "https://h/thredds/wms/G/",
        time: { code: "T", fileBase: "G.nc", step: "P1D" },
      },
    };
    const url = "https://h/thredds/wms/G/G.nc?service=WMS&version=1.3.0&request=GetCapabilities";
    const xml = `<Dimension name="time">2022-01-01T12:00:00Z,2026-12-09T12:00:00Z</Dimension>`;
    const { out, requests } = await run([agg], {}, { [url]: xml });
    expect(out.g).toEqual({ latest: "2026-12-09", start: "2022-01-01" });
    expect(requests).toEqual([url]);
  });
  it("finds latest and start of an ended layer whose data is older than the look-back window, once", async () => {
    const pages = {
      [`${C}e/catalog.xml`]: folders(["2012", "2019"]),
      [`${C}e/2012/catalog.xml`]: ds(["20120105_x.nc"]),
      [`${C}e/2019/catalog.xml`]: ds(["20190301_x.nc", "20190110_x.nc"]),
    };
    const first = await run([mk("e", "ended")], {}, pages);
    expect(first.out.e).toEqual({ latest: "2019-03-01", start: "2012-01-05" });
    const again = await run([mk("e", "ended")], first.out, pages);
    expect(again.requests).toEqual([]);
  });
  it("leaves an active layer with no recent data without an entry", async () => {
    const { out } = await run([mk("n", "active"), mk("a", "active")], {}, pagesFor("a"));
    expect(out.n).toBeUndefined();
    expect(out.a?.latest).toBe("2026-12-10");
  });
  it("matches files by the end of urlPath when the dataset name is a title (NCEI GFS)", async () => {
    const gfs = {
      id: "g",
      status: "ended",
      source: {
        type: "thredds-wms",
        base: "https://h/thredds/wms/G/",
        time: {
          code: "d",
          dir: "YYYYMM/YYYYMMDD/",
          file: "YYYYMMDD",
          fileBase: "gfs_<fbftag>_0000_000.grb2",
          step: "P1D",
        },
      },
    };
    const titled = (n) => `<catalog><dataset name="GFS Grid 3 ${n}" urlPath="G/x/${n}"/></catalog>`;
    const pages = {
      [`${C}G/catalog.xml`]: folders(["202311"]),
      [`${C}G/202311/catalog.xml`]: folders(["20231128", "20231129"]),
      [`${C}G/202311/20231128/catalog.xml`]: titled("gfs_20231128_0000_000.grb2"),
      [`${C}G/202311/20231129/catalog.xml`]: titled("gfs_20231129_0000_000.grb2"),
    };
    const { out } = await run([gfs], {}, pages);
    expect(out.g).toEqual({ latest: "2023-11-29", start: "2023-11-28" });
  });
});
