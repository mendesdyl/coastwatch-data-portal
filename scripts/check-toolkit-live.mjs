#!/usr/bin/env node
// Opt-in live check of everything the Toolkit calls (LIVE=1): the ArcGIS services (a layer JSON request and a
// one-tile export for MapServers), the series CSVs the snapshot job reads, the extent (WKT) files for the first
// estuary and pond, and the link targets. Sent with an Origin header so Access-Control-Allow-Origin shows.
// Writes reports/toolkit-live.md.
if (process.env.LIVE !== "1") {
  console.log("Set LIVE=1 to run (hits NOAA, EPA, USGS and Esri servers).");
  process.exit(0);
}
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ORIGIN = "https://example.github.io";
const read = async (f) => JSON.parse(await readFile(path.join(root, "public/config", f), "utf8"));
const app = await read("app.json");
const toolkit = await read(app.toolkitFile);
const layers = new Map(
  (await Promise.all(app.layerFiles.map(read))).flatMap((d) => d.layers).map((l) => [l.id, l]),
);

async function probe(url, method = "GET") {
  try {
    const r = await fetch(url, {
      method,
      headers: { Origin: ORIGIN },
      signal: AbortSignal.timeout(45_000),
      redirect: "follow",
    });
    const body = method === "GET" ? await r.arrayBuffer() : null;
    return {
      status: r.status,
      acao: r.headers.get("access-control-allow-origin"),
      type: r.headers.get("content-type"),
      bytes: body?.byteLength ?? null,
    };
  } catch (e) {
    return { status: 0, acao: null, type: String(e.message), bytes: null };
  }
}

const rows = [];
const add = async (what, url, extra = {}) => {
  const p = await probe(url);
  const ok =
    p.status >= 200 && p.status < 300 && !/json/.test(p.type ?? "") === !/json/.test(extra.expect ?? "")
      ? true
      : p.status >= 200 && p.status < 300;
  rows.push({ what, url, ...p, ok });
};

const refs = (m) => [...(m.layers ?? []), ...(m.satellite?.layers ?? [])].map((r) => r.layer);
for (const m of toolkit.modules) {
  for (const id of refs(m)) {
    const l = layers.get(id);
    const s = l?.source;
    if (!s) continue;
    if (s.type === "arcgis-mapserver") {
      const layerNo = /show:(\d+)/.exec(s.layers ?? "")?.[1];
      if (layerNo) await add(`${id}: layer info`, `${s.url}/${layerNo}?f=json`);
      await add(
        `${id}: one tile`,
        `${s.url}/export?f=image&bbox=-9000000,3000000,-8000000,4000000&size=256,256&bboxSR=3857&imageSR=3857&layers=${s.layers ?? ""}&format=png32&transparent=true`,
      );
    } else if (s.type === "arcgis-featureserver") {
      await add(`${id}: layer info`, `${s.url}?f=json`);
      await add(`${id}: count`, `${s.url}/query?f=json&where=1%3D1&returnCountOnly=true`);
    }
  }
  for (const l of m.links ?? []) await add(`${m.id}: link "${l.name}"`, l.url);
  if (m.type === "points") {
    if (m.series?.origin) await add(`${m.id}: series CSV (snapshot source)`, m.series.origin);
    const src = layers.get(m.layer)?.source;
    if (src?.origin) await add(`${m.id}: locations CSV (snapshot source)`, src.origin);
    if (m.extent) {
      const snap = JSON.parse(await readFile(path.join(root, "public/snapshots", src.file), "utf8"));
      const first = snap[src.records]?.[0]?.id;
      if (first) await add(`${m.id}: extent of ${first}`, m.extent.url.replace("{id}", first));
    }
  }
}

const lines = [
  "# Toolkit live check",
  "",
  `Run ${new Date().toISOString()} with an \`Origin: ${ORIGIN}\` header.`,
  "",
  "| What | Status | CORS | Type | Bytes |",
  "| --- | --- | --- | --- | --- |",
  ...rows.map(
    (r) =>
      `| ${r.what} | ${r.status || "error"} | ${r.acao ?? "none"} | ${(r.type ?? "").split(";")[0]} | ${r.bytes ?? ""} |`,
  ),
  "",
  `${rows.filter((r) => r.ok).length} of ${rows.length} answered 2xx.`,
  "",
];
await mkdir(path.join(root, "reports"), { recursive: true });
await writeFile(path.join(root, "reports/toolkit-live.md"), lines.join("\n"));
console.log(lines.join("\n"));
