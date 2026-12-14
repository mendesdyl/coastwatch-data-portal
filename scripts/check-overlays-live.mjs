#!/usr/bin/env node
// Opt-in live check of the overlay and reference layers (LIVE=1). For each KML/KMZ layer it walks back
// from today to the latest date whose file exists; for ArcGIS layers it asks the service for its JSON;
// for snapshot layers it records whether the ORIGIN sends CORS headers (the reason a snapshot is needed).
// Every request is sent with an Origin header so Access-Control-Allow-Origin shows. Writes reports/overlays-live.md.
if (process.env.LIVE !== "1") {
  console.log("Set LIVE=1 to run (hits NOAA and Esri servers).");
  process.exit(0);
}
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ORIGIN = "https://example.github.io";
const read = async (f) => JSON.parse(await readFile(path.join(root, "public/config", f), "utf8"));
const app = await read("app.json");
const layers = (await Promise.all(app.layerFiles.map(read))).flatMap((d) => d.layers);

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
async function probe(url, method = "GET") {
  try {
    const r = await fetch(url, { method, headers: { Origin: ORIGIN }, signal: AbortSignal.timeout(30_000) });
    const body = method === "GET" ? await r.arrayBuffer() : null;
    return {
      status: r.status,
      acao: r.headers.get("access-control-allow-origin"),
      bytes: body?.byteLength ?? null,
      type: r.headers.get("content-type"),
    };
  } catch (e) {
    return { status: 0, acao: null, bytes: null, type: String(e.message) };
  }
}
const corsOk = (acao) => acao === "*" || acao === ORIGIN;

const rows = [];
const today = new Date();
for (const l of layers) {
  const s = l.source;
  if (s.type === "kml") {
    const dated = /\{YYYYMMDD\}/.test(s.url);
    let found = null;
    for (let back = 0; back < (dated ? 8 : 1); back++) {
      const d = new Date(today.getTime() - back * 86_400_000);
      const url = s.url.replace("{YYYYMMDD}", ymd(d));
      const r = await probe(url);
      if (r.status === 200) {
        found = { back, url, ...r };
        break;
      }
      found ??= { back: null, url, ...r };
    }
    const ok = found.status === 200;
    rows.push([
      l.id,
      "kml",
      l.status,
      ok ? `OK${found.back ? ` (${found.back} days back)` : ""}` : `FAIL ${found.status}`,
      corsOk(found.acao) ? "yes" : "NO",
      `${found.bytes ?? ""} B`,
      found.url,
    ]);
  } else if (s.type === "arcgis-mapserver" || s.type === "arcgis-featureserver") {
    const r = await probe(`${s.url}?f=json`);
    rows.push([
      l.id,
      s.type,
      l.status,
      r.status === 200 ? "OK" : `FAIL ${r.status}`,
      corsOk(r.acao) ? "yes" : "NO",
      `${r.bytes ?? ""} B`,
      s.url,
    ]);
  } else if (s.type === "snapshot-vector") {
    const r = await probe(s.origin ?? "", "HEAD");
    rows.push([
      l.id,
      s.type,
      l.status,
      `origin ${r.status}`,
      corsOk(r.acao) ? "yes (snapshot not strictly needed)" : "NO (snapshot needed)",
      "",
      s.origin ?? "",
    ]);
  }
}
const lines = [
  "# Overlay and reference layers, live check",
  "",
  `Generated ${new Date().toISOString()} by \`LIVE=1 node scripts/check-overlays-live.mjs\`, requests sent with \`Origin: ${ORIGIN}\`.`,
  "KML rows walk back up to 7 days from today to the newest existing file. ArcGIS rows request `?f=json` (a 200 can still carry an error body: check the notes in config).",
  "",
  "| Layer | Type | Config status | Result | CORS | Size | URL |",
  "|---|---|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.join(" | ")} |`),
  "",
];
await mkdir(path.join(root, "reports"), { recursive: true });
await writeFile(path.join(root, "reports/overlays-live.md"), lines.join("\n"));
const bad = rows.filter((r) => r[3].startsWith("FAIL") && r[2] === "active");
console.log(`${rows.length} layers checked; ${bad.length} active layers failing.`);
for (const b of bad) console.log("  ", b[0], b[3]);
