#!/usr/bin/env node
// Opt-in live smoke test (needs network):  LIVE=1 node scripts/smoke-imagery.mjs   (pnpm smoke:imagery)
// For every xyz-time layer, builds the URL of one tile over the US east coast with OUR tile URL code
// (loaded through Vite's SSR loader), trying the last few days (daily) or the last few 10-minute
// slots (GOES), and records the first that answers 200 plus whether the response allows CORS. Also
// checks one NNVL exportImage. Sequential, 30 s timeout, at most ~4 requests per layer.
// Writes reports/imagery-live.md.  ONLY=id,id selects some layers.
if (process.env.LIVE !== "1") {
  console.error("Live check: hits NOAA servers. Re-run with LIVE=1 (pnpm smoke:imagery sets it).");
  process.exit(0);
}
const { readFile, writeFile, mkdir } = await import("node:fs/promises");
const path = await import("node:path");
const { createServer } = await import("vite");

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const vite = await createServer({
  root,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});
const { tileUrl, rowsAt } = await vite.ssrLoadModule("/src/map/sources/xyzTimeParams.ts");
const { parseStep, isSubDaily } = await vite.ssrLoadModule("/src/core/steps.ts");
const { addDays, todayUtc } = await vite.ssrLoadModule("/src/core/dates.ts");
const { millis } = await vite.ssrLoadModule("/src/time/engine.ts");

const readLayers = async (f) =>
  JSON.parse(await readFile(path.join(root, "public/config/layers", f), "utf8")).layers;
const only = process.env.ONLY?.split(",");
const xyz = (await readLayers("imagery.json")).filter(
  (l) => l.source.type === "xyz-time" && (!only || only.includes(l.id)),
);
const UA = { "User-Agent": "coastwatch-portal-rebuild imagery smoke", Origin: "https://example.github.io" };

async function get(url) {
  try {
    const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30_000) });
    const body = await res.arrayBuffer();
    return {
      status: res.status,
      type: res.headers.get("content-type") ?? "",
      cors: res.headers.get("access-control-allow-origin") ?? "",
      bytes: body.byteLength,
    };
  } catch (e) {
    return {
      status: 0,
      type: "",
      cors: "",
      bytes: 0,
      error: e.name === "TimeoutError" ? "timeout" : e.message,
    };
  }
}

/** Tile [z,x,y] containing lon/lat on a 4326 grid with a one-tile-tall root. */
function tileAt(src, z, lon, lat) {
  const [w, s, e, n] = src.grid.extent;
  const rows = rowsAt(src, z);
  const cols = Math.round(((e - w) / (n - s)) * rows);
  return [z, Math.floor(((lon - w) / (e - w)) * cols), Math.floor(((n - lat) / (n - s)) * rows)];
}

const rows = [];
for (const l of xyz) {
  const src = l.source;
  const step = src.time ? parseStep(src.time.step) : null;
  const sub = step && isSubDaily(step);
  const slots = [];
  if (!step) slots.push({ date: "2026-01-01", time: null });
  else if (sub) {
    const lag = src.time.lagMinutes ?? 40;
    const base = Math.floor((Date.now() - lag * 60_000) / 600_000) * 600_000;
    for (let i = 0; i < 4; i++) {
      const iso = new Date(base - i * 600_000).toISOString();
      slots.push({ date: iso.slice(0, 10), time: iso.slice(11, 16) });
    }
  } else {
    for (let i = 1; i <= 4; i++) slots.push({ date: addDays(todayUtc(), -i), time: null });
  }
  const tile = tileAt(src, Math.min(3, src.maxZoom), -75, 35);
  let result = null;
  for (const slot of slots) {
    const url = tileUrl(src, slot, tile);
    const r = await get(url);
    result = { id: l.id, url, slot, ...r };
    if (r.status === 200) break;
  }
  rows.push(result);
  console.log(l.id, result.status, result.url);
}

// NNVL: one exportImage over the whole world for yesterday.
const nnvl = (await readLayers("gridded.json")).find(
  (l) => l.source.type === "arcgis-image" && l.status === "active" && l.source.time,
);
if (nnvl && (!only || only.includes(nnvl.id))) {
  const date = addDays(todayUtc(), -2);
  const q = new URLSearchParams({
    ...nnvl.source.params,
    f: "image",
    bbox: "-180,-90,180,90",
    bboxSR: "4326",
    imageSR: "4326",
    size: "256,128",
    time: String(millis(date)),
  });
  const url = `${nnvl.source.url}?${q}`;
  const r = await get(url);
  rows.push({ id: nnvl.id, url, slot: { date, time: null }, ...r });
  console.log(nnvl.id, r.status, url);
}
await vite.close();

const md = [
  "# Imagery live check",
  "",
  `Run ${new Date().toISOString()}. One tile near (-75, 35) per layer at the newest slot that answers; 404 on a tile is normal (sparse grid), so a layer with no 200 may only mean that tile is empty.`,
  "",
  "| Layer | HTTP | Content type | Bytes | CORS header | Slot | URL |",
  "|---|---|---|---|---|---|---|",
  ...rows.map(
    (r) =>
      `| ${r.id} | ${r.status || r.error} | ${r.type} | ${r.bytes} | ${r.cors || "none"} | ${r.slot.date}${r.slot.time ? " " + r.slot.time : ""} | ${r.url} |`,
  ),
  "",
].join("\n");
await mkdir(path.join(root, "reports"), { recursive: true });
await writeFile(path.join(root, "reports/imagery-live.md"), md);
