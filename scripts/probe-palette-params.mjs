#!/usr/bin/env node
// Opt-in live probe (needs network):  LIVE=1 node scripts/probe-palette-params.mjs
// For one real palette layer on each of the four non-CORS THREDDS WMS hosts, builds the GetMap tile and
// GetLegendGraphic URLs with OUR builders (src/map/sources/threddsParams.ts, loaded through Vite's SSR
// loader), using a narrow COLORSCALERANGE so most pixels fall outside it, then checks whether
// ABOVEMAXCOLOR / BELOWMINCOLOR (extend, transparent, a hex colour) and NUMCOLORBANDS change the
// response (sha256 of the body vs the default request). Also re-runs the CORS check (Origin header).
// Sequential requests, 600 ms apart, well under 80 in total. Writes reports/palette-params-live.md.
// Env: ONLY=host1,host2 limits hosts.
if (process.env.LIVE !== "1") {
  console.error("Live check: hits NOAA servers. Re-run with LIVE=1.");
  process.exit(0);
}
const { Buffer } = await import("node:buffer");
const { createHash } = await import("node:crypto");
const { readFile, writeFile, mkdir } = await import("node:fs/promises");
const path = await import("node:path");
const { createServer } = await import("vite");
const { pngStats } = await import("./lib/png-alpha.mjs");

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const vite = await createServer({
  root,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});
const { datedPart, getMapParams, legendUrlFor } = await vite.ssrLoadModule(
  "/src/map/sources/threddsParams.ts",
);
const app = JSON.parse(await readFile(new URL("../public/config/app.json", import.meta.url), "utf8"));
const { addDays, todayUtc } = await vite.ssrLoadModule("/src/core/dates.ts");

const layers = JSON.parse(
  await readFile(path.join(root, "public/config/layers/gridded.json"), "utf8"),
).layers;

const UA = { "User-Agent": "coastwatch-portal-rebuild palette-param probe" };
const WORLD = 20037508.342789244;
const DELAY = 600;
const TIMEOUT = 30_000;
const ORIGIN = "https://example.org";
let requests = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (b) => createHash("sha256").update(b).digest("hex").slice(0, 12);

async function get(url, headers = {}) {
  if (requests >= 78) throw new Error("request budget exhausted");
  requests++;
  await sleep(DELAY);
  try {
    const res = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(TIMEOUT) });
    const body = Buffer.from(await res.arrayBuffer());
    return {
      status: res.status,
      type: res.headers.get("content-type") ?? "",
      acao: res.headers.get("access-control-allow-origin"),
      vary: res.headers.get("vary"),
      body,
    };
  } catch (e) {
    return { status: 0, type: "", acao: null, vary: null, body: Buffer.alloc(0), error: e.message };
  }
}

/** One candidate layer per host (first that answers a baseline tile wins). */
const PICKS = [
  { host: "coastwatch.noaa.gov", ids: ["ghrsst-blended-ospo"] },
  { host: "cwcgom.aoml.noaa.gov", ids: ["tchp", "seascapes8"] },
  { host: "opendap.co-ops.nos.noaa.gov", ids: ["cbofsvib00", "wcofsavgnc"] },
  { host: "www.ncei.noaa.gov", ids: ["ncomeast"] },
];

const VALUES = ["extend", "transparent", "0xFF00FF"];
const today = todayUtc();
const only = process.env.ONLY?.split(",");

// Single-file products whose TIME value is not on the file's time axis answer 400; the probe then
// drops TIME (GetMap without TIME returns the file's only slice) and says so in the report.
let dropTime = false;
function tileUrl(layer, inst, dated, extra = {}) {
  const params = { ...getMapParams(layer, inst, dated, app), ...extra };
  if (dropTime) delete params["TIME"];
  const q = new URLSearchParams({
    SERVICE: "WMS",
    REQUEST: "GetMap",
    ...params,
    CRS: "EPSG:3857",
    BBOX: `${-WORLD},${-WORLD},${WORLD},${WORLD}`,
    WIDTH: "256",
    HEIGHT: "256",
  });
  return `${layer.source.base}${dated.path}?${q}`;
}

function withParams(url, extra) {
  const u = new URL(url);
  for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
  return u.toString();
}

const describe = (r) => {
  if (r.error) return { ok: false, note: `error: ${r.error}` };
  const img = r.type.startsWith("image/");
  const st = img ? pngStats(r.body) : null;
  return {
    ok: img,
    status: r.status,
    type: r.type.split(";")[0],
    hash: img ? sha(r.body) : null,
    bytes: r.body.length,
    visible: st?.ok ? st.visible / st.total : null,
    note: img ? "" : `${r.status} ${r.body.toString("utf8", 0, 120).replace(/\s+/g, " ")}`,
  };
};

const results = [];
let corsSample = null;

for (const pick of PICKS) {
  if (only && !only.includes(pick.host)) continue;
  const row = { host: pick.host, layer: null, notes: [], tile: [], legend: [] };
  results.push(row);
  let chosen = null;
  dropTime = false;
  // Baseline: newest of 3 daily candidates that returns an image.
  outer: for (const id of pick.ids) {
    const layer = layers.find((l) => l.id === id);
    if (!layer) continue;
    const span = layer.style.max - layer.style.min;
    const range = [layer.style.min + span * 0.45, layer.style.min + span * 0.55];
    const inst = { uid: "p", id, opacity: 1, visible: true, range };
    const step = layer.source.time.step;
    const stepDays = step === "P8D" ? 8 : 1;
    const lag = layer.latencyDays ? Math.min(layer.latencyDays, 30) : 0;
    for (let i = 0; i < 3; i++) {
      const date = addDays(today, -(lag + i * stepDays));
      const dated = datedPart(layer.source, undefined, { date, time: null });
      if (!dated) continue;
      const url = tileUrl(layer, inst, dated);
      const r = await get(url);
      let d = describe(r);
      row.notes.push(`baseline ${id} ${date}: ${d.ok ? "image" : d.note || d.status}`);
      if (!d.ok && r.status === 400 && dated.params?.TIME) {
        dropTime = true;
        const url2 = tileUrl(layer, inst, dated);
        const r2 = await get(url2);
        d = describe(r2);
        row.notes.push(
          `retry without TIME (TIME ${dated.params.TIME} rejected): ${d.ok ? "image" : d.note || d.status}`,
        );
        if (d.ok) {
          chosen = { layer, inst, dated, url: url2, date, d, r: r2 };
          break outer;
        }
        dropTime = false;
      }
      if (d.ok) {
        chosen = { layer, inst, dated, url, date, d, r };
        break outer;
      }
      if (r.status >= 500 || r.status === 0) break; // server down: do not hammer it
    }
  }
  if (!chosen) {
    row.notes.push("no working baseline tile; param tests skipped for this host");
    continue;
  }
  const { layer, inst, dated, url: baseUrl } = chosen;
  row.layer = layer.id;
  row.date = chosen.date;
  row.range = inst.range;
  row.tile.push({ param: "(default)", value: "", ...chosen.d });
  if (!corsSample) corsSample = { tile: baseUrl };
  const state = { date: chosen.date, time: null };
  const legendBase = legendUrlFor(layer, inst, state, app);
  row.legendUrl = legendBase;

  let legendDefault = null;
  if (legendBase) {
    const r = await get(legendBase);
    legendDefault = describe(r);
    row.legend.push({ param: "(default)", value: "", ...legendDefault });
    corsSample.legend ??= legendBase;
  }

  for (const param of ["BELOWMINCOLOR", "ABOVEMAXCOLOR"]) {
    for (const value of VALUES) {
      const t = describe(await get(tileUrl(layer, inst, dated, { [param]: value })));
      row.tile.push({ param, value, ...t, changed: t.ok && t.hash !== chosen.d.hash });
      if (legendBase) {
        const l = describe(await get(withParams(legendBase, { [param]: value })));
        row.legend.push({ param, value, ...l, changed: l.ok && l.hash !== legendDefault?.hash });
      }
    }
  }
  // Which fixed colour is the default? Both set to black on the tile.
  {
    const t = describe(
      await get(tileUrl(layer, inst, dated, { BELOWMINCOLOR: "0x000000", ABOVEMAXCOLOR: "0x000000" })),
    );
    row.tile.push({
      param: "BELOW+ABOVE",
      value: "0x000000",
      ...t,
      changed: t.ok && t.hash !== chosen.d.hash,
    });
  }
  if (legendBase) {
    const l = describe(await get(withParams(legendBase, { NUMCOLORBANDS: "10" })));
    row.legend.push({
      param: "NUMCOLORBANDS",
      value: "10",
      ...l,
      changed: l.ok && l.hash !== legendDefault?.hash,
    });
  }
  // NUMCOLORBANDS on the tile too (cheap, one request).
  {
    const t = describe(await get(tileUrl(layer, inst, dated, { NUMCOLORBANDS: "10" })));
    row.tile.push({ param: "NUMCOLORBANDS", value: "10", ...t, changed: t.ok && t.hash !== chosen.d.hash });
  }
  // Feature info sample for the CORS table (host-specific).
  if (!corsSample.info) {
    const q = new URLSearchParams({
      SERVICE: "WMS",
      REQUEST: "GetFeatureInfo",
      VERSION: "1.3.0",
      LAYERS: layer.source.layer,
      QUERY_LAYERS: layer.source.layer,
      INFO_FORMAT: "text/xml",
      CRS: "EPSG:3857",
      BBOX: `${-WORLD},${-WORLD},${WORLD},${WORLD}`,
      WIDTH: "256",
      HEIGHT: "256",
      I: "128",
      J: "128",
    });
    corsSample.info = `${layer.source.base}${dated.path}?${q}`;
    corsSample.erddap = layer.data?.erddapId
      ? `https://coastwatch.noaa.gov/erddap/griddap/${layer.data.erddapId}.json?time[(last)]`
      : "https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDsstDaily.json?time[(last)]";
    corsSample.hostForCors = pick.host;
  }
}

// CORS: a tile, a legend, a GetFeatureInfo and an ERDDAP griddap URL, with an Origin header.
const cors = [];
if (corsSample) {
  for (const [name, url] of [
    ["THREDDS GetMap tile", corsSample.tile],
    ["THREDDS GetLegendGraphic", corsSample.legend],
    ["THREDDS GetFeatureInfo", corsSample.info],
    ["ERDDAP griddap .json", corsSample.erddap],
  ]) {
    if (!url) continue;
    const r = await get(url, { Origin: ORIGIN });
    cors.push({
      name,
      host: new URL(url).host,
      status: r.status,
      acao: r.acao,
      vary: r.vary,
      type: r.type.split(";")[0],
    });
  }
}

// ---- report ----
const pct = (v) => (v == null ? "" : `${(v * 100).toFixed(1)}%`);
const cell = (e) =>
  !e
    ? "n/a"
    : e.ok
      ? `${e.status} ${e.type}, ${e.bytes} B, #${e.hash}, visible ${pct(e.visible)}`
      : e.note || "failed";
const out = [];
out.push("# Palette parameters: live probe", "");
out.push(
  `Run ${new Date().toISOString()} by \`LIVE=1 node scripts/probe-palette-params.mjs\`. Requests made: ${requests} (sequential, ${DELAY} ms apart). GetMap tiles are 256x256 of the whole world in EPSG:3857 using \`getMapParams\` and \`legendUrlFor\` from \`src/map/sources/threddsParams.ts\`, with a narrow COLORSCALERANGE (the 45% to 55% slice of the layer's configured range) so most pixels are out of range. "Changed" means the sha256 of the body differs from the default request. "Visible" is the share of non-transparent pixels.`,
  "",
);
for (const r of results) {
  out.push(`## ${r.host}`, "");
  if (!r.layer) {
    out.push(...r.notes.map((n) => `- ${n}`), "");
    continue;
  }
  out.push(`Layer \`${r.layer}\`, date ${r.date}, range ${r.range.map((n) => +n.toFixed(4)).join(",")}.`, "");
  if (r.notes.length) out.push(...r.notes.map((n) => `- ${n}`), "");
  out.push(`Legend URL: \`${r.legendUrl}\``, "");
  out.push(
    "| param | value | tile changed? | tile response | legend changed? | legend response |",
    "|---|---|---|---|---|---|",
  );
  const keys = [...new Set([...r.tile, ...r.legend].map((e) => `${e.param}|${e.value}`))];
  for (const k of keys) {
    const t = r.tile.find((e) => `${e.param}|${e.value}` === k);
    const l = r.legend.find((e) => `${e.param}|${e.value}` === k);
    const yn = (e) =>
      !e ? "n/a" : e.param === "(default)" ? "(baseline)" : e.ok ? (e.changed ? "yes" : "no") : "error";
    const [p, v] = k.split("|");
    out.push(`| ${p} | ${v || ""} | ${yn(t)} | ${cell(t)} | ${yn(l)} | ${cell(l)} |`);
  }
  out.push("");
}
out.push("## CORS (request sent with `Origin: " + ORIGIN + "`)", "");
out.push(
  "| request | host | status | content-type | Access-Control-Allow-Origin | Vary |",
  "|---|---|---|---|---|---|",
);
for (const c of cors)
  out.push(`| ${c.name} | ${c.host} | ${c.status} | ${c.type} | ${c.acao ?? "(none)"} | ${c.vary ?? ""} |`);
out.push("");
await mkdir(path.join(root, "reports"), { recursive: true });
await writeFile(path.join(root, "reports/palette-params-live.md"), out.join("\n"));
await vite.close();
console.log(`wrote reports/palette-params-live.md (${requests} requests)`);
