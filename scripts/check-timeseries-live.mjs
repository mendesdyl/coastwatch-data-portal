#!/usr/bin/env node
// Live check (LIVE=1): requests the ERDDAP PNG time series for a handful of layers (one per distinct
// template shape, plus the first few), and a WMS GetFeatureInfo for the first THREDDS layer, then writes
// reports/timeseries-live.md. The substitution mirrors src/services/timeseries.ts fillTimeseries(), which
// timeseries.test.ts checks against the original portal. Bodies are not read beyond the content type.
//
// `--all` sweeps every layer in public/config/layers/*.json that has data.timeseries (one point, the app's
// default 15-day window ending at the layer's latest date) and writes reports/timeseries-live-all.md.
//
//   LIVE=1 node scripts/check-timeseries-live.mjs
//   LIVE=1 node scripts/check-timeseries-live.mjs --all
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import path from "node:path";

if (process.env.LIVE !== "1") {
  console.log("Set LIVE=1 to run this check against NOAA.");
  process.exit(0);
}

// ---------- --all: every layer with data.timeseries ----------

// Ported from src/services/timeseries.ts (fillTimeseries, normalizePoint, timeseriesUrl with "png",
// defaultWindow, DEFAULT_WINDOW_DAYS) and src/services/dataAccess.ts (splitErddap, formatCoord). Keep in step.
const PNG_STYLE = "&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420";
const DEFAULT_WINDOW_DAYS = 15;
const SWEEP_POINT = { name: "NW Atlantic", lat: 38, lon: -70 };
const SWEEP_CONCURRENCY = 2;
const SWEEP_TIMEOUT_MS = 60_000;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const formatCoord = (n) => String(Math.round(n * 1e4) / 1e4);
const splitErddap = (url) => {
  const m = /^(.*\/griddap\/)([^/?.]+)(?:\.[a-z0-9]+)?(?:\?(.*))?$/i.exec(url);
  return m ? { root: m[1] ?? "", id: m[2] ?? "", query: m[3] ?? "" } : null;
};
const addDaysIso = (s, n) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
function fillTimeseries(template, w, lat, lon) {
  let s = template.replace("SSSS", w.start).replace("EEEE", w.end);
  if (s.includes("PPPP")) s = s.replaceAll("PPPP", String(lat));
  if (s.includes("GGGG")) s = s.replaceAll("GGGG", String(lon));
  return s;
}
function normalizePoint(lon, lat) {
  const wrapped = ((((lon + 180) % 360) + 360) % 360) - 180;
  const clampedLat = Math.min(90, Math.max(-90, lat));
  return [Number(formatCoord(wrapped)), Number(formatCoord(clampedLat))];
}
function defaultWindow(selected, latest, days = DEFAULT_WINDOW_DAYS) {
  const end = selected < latest ? selected : latest;
  return { start: addDaysIso(end, -days), end };
}
/** The PNG request exactly as timeseriesUrl(cfg, req, "png") builds it. */
function timeseriesPngUrl(template, w, lat, lon) {
  const parts = splitErddap(template);
  if (!parts) return null;
  const filled = fillTimeseries(parts.query, w, formatCoord(lat), formatCoord(lon));
  return `${parts.root}${parts.id}.png?${filled}${PNG_STYLE}`;
}

/** Point inside the layer's bounds ([west, south, east, north]) when it has one, else the default point. */
function pointFor(layer) {
  const b = layer.bounds;
  if (Array.isArray(b) && b.length === 4 && b.every((v) => typeof v === "number")) {
    const [w, s, e, n] = b;
    const [lon, lat] = [(w + e) / 2, (s + n) / 2];
    return { name: "layer bounds centre", lat, lon };
  }
  return SWEEP_POINT;
}

/** Group a failure by its likely cause, from the status, the ERDDAP message and the time step. */
function classify(r) {
  if (r.ok) return null;
  if (r.status.startsWith("error")) {
    return /timeout|aborted|TimeoutError/i.test(r.status) ? "timeout (60 s)" : "network error";
  }
  const body = r.body ?? "";
  if (r.status === "404" && /text\/html/i.test(r.type)) return "404 page (dataset or path gone)";
  if (/Unknown datasetID|datasetID.*not found|dataset.*not found/i.test(body)) {
    return "dataset gone (unknown datasetID)";
  }
  if (/Variable not found|unrecognized variable|not a variable|Unknown variable/i.test(body)) {
    return "wrong variable (not in dataset)";
  }
  if (/no matching results/i.test(body)) {
    return r.coarse
      ? "no time steps in 15-day window (monthly/weekly/8-day product)"
      : "no matching results (no data for window or point)";
  }
  if (/out of range|outside|invalid|bad request|must be between/i.test(body)) {
    return "point or window out of range";
  }
  if (r.png === false && r.status === "200") return "200 but not a PNG";
  const first = body.split(/\r?\n/).find((l) => l.trim()) ?? `HTTP ${r.status}, empty body`;
  return `other: ${first.trim().slice(0, 80)}`;
}

async function sweepAll(root) {
  const dir = path.join(root, "public/config/layers");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  const snap = JSON.parse(await readFile(path.join(root, "public/snapshots/latest.json"), "utf8"));
  const today = new Date().toISOString().slice(0, 10);
  const fallbackEnd = addDaysIso(today, -2);

  const all = [];
  for (const f of files) {
    const doc = JSON.parse(await readFile(path.join(dir, f), "utf8"));
    for (const l of doc.layers ?? []) if (l.data?.timeseries) all.push({ file: f, layer: l });
  }

  const jobs = all.map(({ file, layer }) => {
    const latestSnap = snap.layers?.[layer.id]?.latest ?? null;
    const latest = latestSnap ?? fallbackEnd;
    const w = defaultWindow(latest, latest);
    const p = pointFor(layer);
    const [x, y] = normalizePoint(p.lon, p.lat);
    const url = timeseriesPngUrl(layer.data.timeseries, w, y, x);
    const step = layer.source?.time?.step ?? "";
    const code = layer.source?.time?.code ?? "";
    const coarse = !/^P1D$/.test(step) && step !== "";
    return {
      id: layer.id,
      file,
      step: `${code} ${step}`.trim() || "?",
      window: `${w.start} to ${w.end}`,
      latestSource: latestSnap ? "snapshot" : "fallback (today-2)",
      point: `${p.name} (${formatCoord(y)}, ${formatCoord(x)})`,
      url,
      coarse,
    };
  });

  const UA = "coastwatch-portal-live-check";
  const results = new Array(jobs.length);
  let done = 0;
  async function probe(job) {
    const row = { ...job, status: "", type: "", png: false, ok: false, body: "" };
    try {
      const res = await fetch(job.url, {
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(SWEEP_TIMEOUT_MS),
      });
      row.status = String(res.status);
      row.type = res.headers.get("content-type") ?? "";
      const buf = Buffer.from(await res.arrayBuffer());
      row.png = buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC);
      row.ok = res.status === 200 && row.type.startsWith("image/png") && row.png;
      if (!row.ok) row.body = buf.toString("utf8").slice(0, 300);
    } catch (e) {
      row.status = `error: ${e.name === "TimeoutError" || e.name === "AbortError" ? "timeout" : e.message}`;
    }
    row.cause = classify(row);
    return row;
  }
  const pool = async (items, fn) => {
    let k = 0;
    await Promise.all(
      Array.from({ length: SWEEP_CONCURRENCY }, async () => {
        while (k < items.length) {
          const i = k++;
          await fn(i);
        }
      }),
    );
  };
  await pool(jobs, async (i) => {
    results[i] = await probe(jobs[i]);
    results[i].attempts = 1;
    done++;
    console.error(`[${done}/${jobs.length}] ${jobs[i].id} ${results[i].ok ? "ok" : "FAIL"}`);
  });
  // A timeout is retried once: ERDDAP VIIRS requests sit near the 60 s limit under load.
  const timedOut = results
    .map((r, i) => i)
    .filter((i) => !results[i].ok && results[i].cause === "timeout (60 s)");
  await pool(timedOut, async (k) => {
    const i = timedOut[k];
    const again = await probe(jobs[i]);
    again.attempts = 2;
    results[i] = again;
    console.error(`retry ${jobs[i].id} ${again.ok ? "ok" : "FAIL"}`);
  });

  const cell = (s) => String(s).replace(/\|/g, "\\|").replace(/\s+/g, " ");
  const okCount = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  const groups = new Map();
  for (const r of failed) {
    if (!groups.has(r.cause)) groups.set(r.cause, []);
    groups.get(r.cause).push(r.id);
  }
  const md = [
    "# Time series sweep, every layer with a timeseries template",
    "",
    `Run ${new Date().toISOString()}. ${all.length} layers with \`data.timeseries\`; ${okCount} returned a PNG, ${failed.length} failed.`,
    "",
    "Request: the app's PNG builder (src/services/timeseries.ts), default window = 15 days ending at the layer's",
    "latest date (public/snapshots/latest.json, else today minus 2 days). Point: NW Atlantic 38N, 70W unless the",
    "layer has a `bounds` field. Two requests at a time, 60 s timeout; a timeout is retried once. Error bodies are the first 300 characters.",
    "",
    "## Summary",
    "",
    "| Cause | Layers | Ids |",
    "| --- | --- | --- |",
    ...[...groups]
      .sort((a, b) => b[1].length - a[1].length)
      .map(([c, ids]) => `| ${cell(c)} | ${ids.length} | ${ids.join(", ")} |`),
    "",
    `Passed: ${okCount} of ${all.length}.`,
    "",
    "## Table",
    "",
    "| Layer | File | Time code / step | Latest source | Window | Point | Attempts | HTTP | Content type | PNG | Cause | Error body (300 chars) |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...results.map(
      (r) =>
        `| ${cell(r.id)} | ${cell(r.file)} | ${cell(r.step)} | ${cell(r.latestSource)} | ${cell(r.window)} | ${cell(r.point)} | ${r.attempts} | ${cell(r.status)} | ${cell(r.type)} | ${r.png ? "yes" : "NO"} | ${cell(r.cause ?? "")} | ${cell(r.body)} |`,
    ),
    "",
    "## Request URLs",
    "",
    ...results.map((r) => `- ${r.id}: ${r.url}`),
    "",
  ].join("\n");
  await mkdir(path.join(root, "reports"), { recursive: true });
  await writeFile(path.join(root, "reports/timeseries-live-all.md"), md);
  console.log(
    `${okCount} of ${all.length} passed; ${failed.length} failed. Wrote reports/timeseries-live-all.md`,
  );
}
if (process.argv.includes("--all")) {
  await sweepAll(path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."));
  process.exit(0);
}
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const layers = JSON.parse(
  await readFile(path.join(root, "public/config/layers/gridded.json"), "utf8"),
).layers;
const withTs = layers.filter((l) => l.data?.timeseries);

const shape = (t) => t.replace(/^[^?]*\?\w+/, "").replace(/\d\d(%3a|:)\d\d(%3a|:)\d\dZ/g, "HH");
const seen = new Set();
const picks = withTs.filter((l, i) => {
  const k = shape(l.data.timeseries);
  const fresh = !seen.has(k);
  seen.add(k);
  return fresh || i % 6 === 0; // every distinct template shape, plus every sixth layer
});

const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const POINTS = [
  { name: "NW Atlantic", lon: -70, lat: 36 },
  { name: "Gulf of Alaska", lon: -145, lat: 55 },
];
const UA = "coastwatch-portal-live-check";
const rows = [];
for (const l of picks) {
  const m = /^(.*\/griddap\/)([^/?.]+)(?:\.[a-z0-9]+)?\?(.*)$/i.exec(l.data.timeseries);
  for (const p of POINTS) {
    // A window that ends two weeks back so every product (latency up to a few days) has data.
    const q = m[3]
      .replace("SSSS", day(30))
      .replace("EEEE", day(14))
      .replaceAll("PPPP", p.lat)
      .replaceAll("GGGG", p.lon);
    const url = `${m[1]}${m[2]}.png?${q}&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420`;
    let status;
    let type = "";
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(45_000) });
      status = String(res.status);
      type = res.headers.get("content-type") ?? "";
      await res.arrayBuffer();
    } catch (e) {
      status = `error: ${e.message}`;
    }
    rows.push({
      id: l.id,
      point: p.name,
      status,
      type,
      ok: status === "200" && type.startsWith("image/png"),
    });
  }
}

// GetFeatureInfo for the first gridded THREDDS layer with a plain daily file.
const sst = layers.find((l) => l.id === "ghrsst-blended-ospo");
const date = day(4).replaceAll("-", "");
const gfi = `${sst.source.base}${day(4).slice(0, 4)}/${date}000000-OSPO-L4_GHRSST-SSTfnd-Geo_Polar_Blended_Night-GLOB-v02.0-fv01.0.nc?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo&LAYERS=analysed_sst&QUERY_LAYERS=analysed_sst&STYLES=&CRS=EPSG:4326&BBOX=35.95,-70.05,36.05,-69.95&WIDTH=101&HEIGHT=101&I=50&J=50&INFO_FORMAT=text/xml`;
let gfiLine;
try {
  const res = await fetch(gfi, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(45_000) });
  const text = await res.text();
  gfiLine = `${res.status}, value ${/<value>([^<]*)<\/value>/.exec(text)?.[1] ?? "(none)"}`;
} catch (e) {
  gfiLine = `error: ${e.message}`;
}

const md = [
  "# Time series and point value, live check",
  "",
  `Run ${new Date().toISOString()} (window ${day(30)} to ${day(14)}). One layer per distinct \`timeseries\` template shape (${picks.length} of ${withTs.length}).`,
  "",
  "| Layer | Point | HTTP | Content type | PNG |",
  "| --- | --- | --- | --- | --- |",
  ...rows.map((r) => `| ${r.id} | ${r.point} | ${r.status} | ${r.type} | ${r.ok ? "yes" : "NO"} |`),
  "",
  `GetFeatureInfo (ghrsst-blended-ospo, ${day(4)}): ${gfiLine}`,
  "",
].join("\n");
await mkdir(path.join(root, "reports"), { recursive: true });
await writeFile(path.join(root, "reports/timeseries-live.md"), md);
console.log(md);
