#!/usr/bin/env node
// Live check (LIVE=1): requests the ERDDAP PNG time series for a handful of layers (one per distinct
// template shape, plus the first few), and a WMS GetFeatureInfo for the first THREDDS layer, then writes
// reports/timeseries-live.md. The substitution mirrors src/services/timeseries.ts fillTimeseries(), which
// timeseries.test.ts checks against the original portal. Bodies are not read beyond the content type.
//
//   LIVE=1 node scripts/check-timeseries-live.mjs
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

if (process.env.LIVE !== "1") {
  console.log("Set LIVE=1 to run this check against NOAA.");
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
    let status = "error";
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
