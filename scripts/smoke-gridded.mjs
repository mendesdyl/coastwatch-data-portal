#!/usr/bin/env node
// Opt-in live smoke test (needs network):  LIVE=1 node scripts/smoke-gridded.mjs   (pnpm smoke:gridded)
// For every thredds-wms layer, walk back from today in the product's own step (using OUR time engine
// and OUR GetMap parameter builder, loaded through Vite's SSR loader), request a 512x512 GetMap PNG of
// one North Atlantic tile (90 degrees wide) in EPSG:3857 and record the latest date that loads, the HTTP status, and
// whether the image has any non-transparent pixel (scripts/lib/png-alpha.mjs decodes the PNG alpha).
// At most 4 requests in flight, 30 s timeout, one retry on network errors / 5xx.
// Layers with `latencyDays` in config start walking back that many days before today (LATENCY_DAYS=n overrides, for probing).
// Writes reports/gridded-smoke.md.  LIMIT=n limits layers; ONLY=id,id selects some (a partial run
// writes reports/gridded-smoke-partial.md instead).
if (process.env.LIVE !== "1") {
  console.error("Live check: hits NOAA servers. Re-run with LIVE=1 (pnpm smoke:gridded sets it).");
  process.exit(0);
}
const { Buffer } = await import("node:buffer");
const { readFile, writeFile, mkdir } = await import("node:fs/promises");
const path = await import("node:path");
const { createServer } = await import("vite");
const { pngStats } = await import("./lib/png-alpha.mjs");
const { smokeLag } = await import("./lib/smoke-lag.mjs");

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const vite = await createServer({
  root,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});
const { datedPart, getMapParams } = await vite.ssrLoadModule("/src/map/sources/threddsParams.ts");
const { addDays, addMonths, todayUtc } = await vite.ssrLoadModule("/src/core/dates.ts");

const app = JSON.parse(await readFile(path.join(root, "public/config/app.json"), "utf8"));
const layers = JSON.parse(
  await readFile(path.join(root, "public/config/layers/gridded.json"), "utf8"),
).layers.filter((l) => l.source.type === "thredds-wms");
const only = process.env.ONLY?.split(",");
const picked = layers
  .filter((l) => !only || only.includes(l.id))
  .slice(0, Number(process.env.LIMIT) || Infinity);

const UA = { "User-Agent": "coastwatch-portal-rebuild gridded smoke" };
// One map-sized tile (the north-west quarter of Web Mercator, 90 degrees wide): whole-world images
// time out on the server.
const HALF_WORLD = 20037508.342789244;
const TILE = [-HALF_WORLD / 2, 0, 0, HALF_WORLD / 2];
const TIMEOUT = 30_000;
const MAX_INFLIGHT = 4;

// Concurrency limiter shared by every request.
let inflight = 0;
const waiters = [];
async function slot() {
  if (inflight >= MAX_INFLIGHT) await new Promise((r) => waiters.push(r));
  inflight++;
}
function release() {
  inflight--;
  waiters.shift()?.();
}

async function fetchOnce(url) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(TIMEOUT) });
  const body = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type: res.headers.get("content-type") ?? "", body };
}
async function get(url) {
  await slot();
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await fetchOnce(url);
        if (r.status >= 500 && attempt === 0) continue;
        return r;
      } catch (e) {
        if (attempt === 0) continue;
        return {
          status: 0,
          type: "",
          body: Buffer.alloc(0),
          error: e.name === "TimeoutError" ? "timeout" : e.message,
        };
      }
    }
  } finally {
    release();
  }
}

/** Candidate dates, newest first, spaced by the product's native step. */
function candidates(layer, rawToday) {
  // Layers with a known publication lag start their walk that many days back (config `latencyDays`).
  const lag = smokeLag(layer, process.env.LATENCY_DAYS);
  const today = lag > 0 ? addDays(rawToday, -lag) : rawToday;
  const step = layer.source.time.step;
  const n =
    step === "P1M"
      ? 7
      : step === "P1Y"
        ? 4
        : step === "P7D" || step === "P8D"
          ? 9
          : step.startsWith("PT")
            ? 14
            : 21;
  const out = [];
  for (let i = 0; i < n; i++) {
    if (step === "P1M") out.push(addMonths(today, -i));
    else if (step === "P1Y") out.push(i === 0 ? today : `${Number(today.slice(0, 4)) - i}-06-15`);
    else if (step === "P7D") out.push(addDays(today, -7 * i));
    else if (step === "P8D") out.push(addDays(today, -8 * i));
    else out.push(addDays(today, -i));
  }
  return out;
}

function mapUrl(layer, dated) {
  const params = getMapParams(layer, { uid: "s", id: layer.id, opacity: 1, visible: true }, dated, app);
  const q = new URLSearchParams({
    SERVICE: "WMS",
    REQUEST: "GetMap",
    ...params,
    CRS: "EPSG:3857",
    BBOX: TILE.join(","),
    WIDTH: "512",
    HEIGHT: "512",
  });
  return `${layer.source.base}${dated.path}?${q}`;
}

const today = todayUtc();
async function probe(layer) {
  const row = {
    id: layer.id,
    title: layer.title,
    status: layer.status,
    code: layer.source.time.code,
    step: layer.source.time.step,
  };
  if (layer.source.time.code === "f")
    return { ...row, result: "skipped", reason: "sector scrape needs snapshots (M9)" };
  const seen = new Set();
  const failures = [];
  const dates = candidates(layer, today);
  for (const date of dates) {
    const dated = datedPart(layer.source, undefined, {
      date,
      time: layer.source.time.step.startsWith("PT") ? "12:00" : null,
    });
    if (!dated) return { ...row, result: "skipped", reason: "no file per date" };
    const url = mapUrl(layer, dated);
    if (seen.has(url)) continue;
    seen.add(url);
    const r = await get(url);
    if (r.type.startsWith("image/")) {
      const st = pngStats(r.body);
      return {
        ...row,
        result: st.ok && st.visible === 0 ? "empty" : "ok",
        date,
        httpStatus: r.status,
        bytes: r.body.length,
        visible: st.ok ? st.visible / st.total : null,
        steps: failures.length,
        file: dated.path.split("/").pop(),
        reason: st.ok && st.visible === 0 ? "valid PNG but fully transparent at global extent" : "",
      };
    }
    failures.push(r.error ?? String(r.status));
  }
  const all404 = failures.every((f) => f === "404" || f === "400");
  const reason =
    layer.status === "ended"
      ? "product ended (config status)"
      : all404
        ? `no file in the last ${dates.length} ${layer.source.time.step} steps (HTTP ${failures[0]}); check template or product latency`
        : `errors: ${[...new Set(failures)].join(", ")}`;
  return { ...row, result: "fail", httpStatus: failures[0], reason };
}

// Layers run through a small worker pool; the global limiter also caps in-flight requests at 4.
const results = new Array(picked.length);
let next = 0;
await Promise.all(
  Array.from({ length: MAX_INFLIGHT }, async () => {
    while (next < picked.length) {
      const i = next++;
      results[i] = await probe(picked[i]);
      const r = results[i];
      console.log(
        `${String(i + 1).padStart(3)}/${picked.length} ${r.id.padEnd(30)} ${r.result.padEnd(7)} ${r.date ?? ""} ${r.reason ?? ""}`,
      );
    }
  }),
);
await vite.close();

const count = (f) => results.filter(f).length;
const lagDays = (r) => Math.round((Date.parse(today) - Date.parse(r.date)) / 864e5);
const md = [
  "# Gridded layers: live smoke check",
  "",
  `Run ${new Date().toISOString()} by \`node scripts/smoke-gridded.mjs\` (\`pnpm smoke:gridded\`). For each \`thredds-wms\` layer: walk back from ${today} in the product's native step (up to 21 daily steps; 9 weekly; 7 monthly; 4 yearly; 14 days for 10-minute/hourly products, probed at 12:00 UTC) using the time engine, and request a 512x512 GetMap PNG of one North Atlantic tile (90 degrees wide) in EPSG:3857 with the layer's default palette and range. "Visible" is the fraction of pixels with alpha > 0, decoded from the PNG's IDAT stream (\`scripts/lib/png-alpha.mjs\`); "empty" means a valid PNG with no visible pixel. Concurrency 4, 30 s timeout, one retry.`,
  "",
  "## Summary",
  "",
  `- Layers checked: ${results.length}`,
  `- Loadable with data: ${count((r) => r.result === "ok")}`,
  `- Loadable but fully transparent: ${count((r) => r.result === "empty")}`,
  `- No loadable date in the window: ${count((r) => r.result === "fail")} (of which config status ended: ${count((r) => r.result === "fail" && r.status === "ended")})`,
  `- Skipped: ${count((r) => r.result === "skipped")}`,
  `- Latest date is today or yesterday: ${count((r) => r.date && lagDays(r) <= 1)}; older than a week: ${count((r) => r.date && lagDays(r) > 7)}`,
  "",
  "## Per layer",
  "",
  "| Layer | Code | Step | Status | Result | Latest loadable date | HTTP | Visible | Note |",
  "|---|---|---|---|---|---|---|---|---|",
  ...results.map(
    (r) =>
      `| ${r.id} | ${r.code} | ${r.step} | ${r.status} | ${r.result} | ${r.date ?? "—"} | ${r.httpStatus ?? "—"} | ${r.visible == null ? "—" : `${(r.visible * 100).toFixed(1)}%`} | ${r.reason ?? ""} |`,
  ),
  "",
];
// A partial run must not replace the full report.
const partial = only !== undefined || Boolean(process.env.LIMIT);
const out = path.join(root, "reports", partial ? "gridded-smoke-partial.md" : "gridded-smoke.md");
await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, md.join("\n"));
console.log(md.slice(6, 14).join("\n"));
