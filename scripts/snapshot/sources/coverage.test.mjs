import { describe, expect, it } from "vitest";
import { coverageSource, inTurn } from "./coverage.mjs";

const time = { code: "d", dir: "YYYY/", file: "YYYYMMDD", fileBase: "<fbftag>_x.nc", step: "P1D" };
const mk = (id, extra = {}) => ({
  id,
  status: "active",
  source: { type: "thredds-wms", base: `https://h/thredds/wms/${id}/`, time },
  ...extra,
});
const C = "https://h/thredds/catalog/";
const ds = (names) =>
  `<catalog>${names.map((n) => `<dataset name="${n}" urlPath="p/${n}"/>`).join("")}</catalog>`;
const folders = (names) =>
  `<catalog>${names.map((n) => `<catalogRef xlink:href="${n}/catalog.xml" xlink:title="${n}"/>`).join("")}</catalog>`;
const standIn = (id) => ({
  type: "arcgis-image",
  url: `https://a/${id}/ImageServer/exportImage`,
  time: { code: "z", step: "P7D" },
});
const days = '{"timeInfo":{"timeExtent":[726105600000,1788739199000]}}';

/** `pages`: address → body, or a status number, or "slow". Maps are asked at "map:<id>:<date>". */
async function run(layers, { pages, latest = {}, prev = {}, expired = false }) {
  const asked = [];
  const answer = (url) => {
    asked.push(url);
    const p = pages[url] ?? 404;
    if (p === "slow") throw new Error("The operation was aborted due to timeout");
    if (typeof p === "number" && p >= 500) throw new Error(`HTTP ${p}`);
    const ok = typeof p !== "number";
    return {
      ok,
      status: ok ? 200 : p,
      body: ok ? Buffer.from(p) : null,
      headers: new Map([["content-type", p === "png" ? "image/png" : "text/xml"]]),
    };
  };
  let written;
  await coverageSource.run({
    layers: layers.filter((l) => l.source.type === "thredds-wms"),
    configLayers: layers,
    today: "2026-12-24",
    log: () => {},
    expired: () => expired,
    mapUrl: (l, date) => `map:${l.id}:${date}`,
    http: {
      request: async (url) => answer(url),
      text: async (url) => {
        const r = answer(url);
        return r.ok ? r.body.toString() : null;
      },
    },
    mapHttp: { request: async (url) => answer(url) },
    store: { readJson: async (f) => (f === "latest.json" ? { layers: latest } : prev) },
    attempt: async (_f, job) => (written = (await job()).body),
  });
  return { ...written, asked };
}
const top = { [`${C}catalog.xml`]: folders(["x"]) };
const listed = (id) => ({ [`${C}${id}/catalog.xml`]: folders(["2026"]) });
const entry = { latest: "2026-12-20", start: "2020-01-01" };

describe("coverage source: a layer's own files", () => {
  it("calls a folder that is not found removed, while the server answers for the rest", async () => {
    const { down } = await run([mk("a")], { pages: top, latest: { a: entry } });
    expect(down).toEqual({ a: { state: "removed", detail: "HTTP 404", since: "2026-12-24" } });
  });
  it("marks nothing when the whole server is unreachable or busy", async () => {
    expect((await run([mk("a")], { pages: {} })).down).toEqual({});
    const busy = { ...top, ...listed("a"), "map:a:2026-12-20": 503 };
    expect((await run([mk("a")], { pages: busy, latest: { a: entry } })).down).toEqual({});
    const slow = { ...busy, "map:a:2026-12-20": "slow" };
    expect((await run([mk("a")], { pages: slow, latest: { a: entry } })).down).toEqual({});
  });
  it("needs a firm refusal on the newest and the first day to call it an error", async () => {
    const pages = { ...top, ...listed("a"), "map:a:2026-12-20": 500, "map:a:2020-01-01": 500 };
    const { down } = await run([mk("a")], { pages, latest: { a: entry } });
    expect(down.a).toEqual({ state: "error", detail: "HTTP 500", since: "2026-12-24" });
    const older = { ...pages, "map:a:2020-01-01": "png" };
    expect((await run([mk("a")], { pages: older, latest: { a: entry } })).down).toEqual({});
  });
  it("does not make the server draw a layer that a backup can draw", async () => {
    const layer = mk("a", { fallbacks: [{ source: standIn("s") }] });
    const { asked } = await run([layer], { pages: { ...top, ...listed("a") }, latest: { a: entry } });
    expect(asked.filter((u) => u.startsWith("map:"))).toEqual([]);
  });
  it("calls a folder without any dated file empty", async () => {
    const pages = { ...top, ...listed("a"), [`${C}a/2026/catalog.xml`]: ds([]) };
    expect((await run([mk("a")], { pages })).down.a?.state).toBe("empty");
  });
  it("remembers since when, as long as the reason stays the same", async () => {
    const prev = {
      down: { a: { state: "removed", since: "2026-12-16" }, b: { state: "error", since: "2026-12-14" } },
    };
    const { down } = await run([mk("a"), mk("b")], { pages: top, prev });
    expect(down.a.since).toBe("2026-12-16");
    expect(down.b).toMatchObject({ state: "removed", since: "2026-12-24" });
  });
});

describe("coverage source: other services' dates", () => {
  it("records each data set once, under the name the app looks it up by", async () => {
    const layers = ["a", "b"].map((id) => mk(id, { fallbacks: [{ source: standIn("s") }] }));
    const { sources, asked } = await run(layers, {
      pages: { ...top, "https://a/s/ImageServer?f=json": days },
    });
    expect(sources).toEqual({ "https://a/s/ImageServer": { start: "1993-01-04", end: "2026-09-06" } });
    expect(asked.filter((u) => u.includes("ImageServer"))).toHaveLength(1);
  });
  it("keeps the last known dates when a service does not answer or time is up", async () => {
    const layers = [mk("a", { fallbacks: [{ source: standIn("s") }] })];
    const prev = { sources: { "https://a/s/ImageServer": { start: "1993-01-04", end: "2026-08-30" } } };
    expect((await run(layers, { pages: top, prev })).sources).toEqual(prev.sources);
    const down = { a: { state: "removed", since: "2026-12-16" } };
    const kept = await run(layers, { pages: top, prev: { ...prev, down }, expired: true });
    expect(kept).toMatchObject({ down, sources: prev.sources, asked: [] });
  });
});

describe("coverage source: ended products and single files", () => {
  const file = "https://o/thredds/wms/U/U.nc";
  const stand = {
    type: "thredds-wms",
    base: "https://o/thredds/wms/U/",
    layer: "D20",
    time: { code: "T", fileBase: "U.nc", step: "P1D" },
  };
  const caps = `<Layer><Name>D20</Name><Dimension name="time">2012-08-27T12:00:00Z,2026-12-23T12:00:00Z</Dimension></Layer>`;
  const pages = {
    ...top,
    ...listed("a"),
    [`${file}?service=WMS&version=1.3.0&request=GetCapabilities`]: caps,
    "map:a:2026-12-20": 500,
    "map:a:2020-01-01": 500,
  };
  it("reads the dates of a backup's file, and checks an ended layer's own maps", async () => {
    const l = mk("a", { status: "ended", fallbacks: [{ source: stand }] });
    const r = await run([l], { pages, latest: { a: entry } });
    expect(r.sources).toEqual({ [file]: { start: "2012-08-27", end: "2026-12-23" } });
    expect(r.down.a).toMatchObject({ state: "error", detail: "HTTP 500" });
  });
  it("draws no map for a live layer with a backup", async () => {
    const r = await run([mk("a", { fallbacks: [{ source: stand }] })], { pages, latest: { a: entry } });
    expect(r.down).toEqual({});
    expect(r.asked.filter((u) => u.startsWith("map:"))).toEqual([]);
  });
});

describe("inTurn", () => {
  it("starts each run elsewhere, so every layer comes first within a day", () => {
    const list = [..."abcdefgh"];
    const runs = [0, 1, 2, 3, 4].map((n) => inTurn(list, n * 3 * 3600_000));
    expect(runs.map((r) => r[0])).toEqual(["a", "c", "e", "g", "a"]);
    for (const r of runs) expect([...r].sort()).toEqual(list);
    expect(inTurn([], 0)).toEqual([]);
  });
});
