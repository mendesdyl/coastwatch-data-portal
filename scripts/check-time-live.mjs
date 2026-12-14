#!/usr/bin/env node
// Live check of the time engine: for one product per time code, walk back from today until a date
// whose file exists on THREDDS (WMS GetMap returns a PNG), using OUR engine's URL. Where the original
// portal's createFilename() builds a different URL for that date, request it too, so we know which is right.
// Writes reports/time-live.md. Needs network; run on demand:  node scripts/check-time-live.mjs
process.env.TZ = "America/New_York";
const { readFile, writeFile, mkdir } = await import("node:fs/promises");
const { existsSync } = await import("node:fs");
const path = await import("node:path");
const { createServer } = await import("vite");

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
// Load the TypeScript engine through Vite's SSR loader, so this script tests the real module.
const vite = await createServer({
  root,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});
const { buildDatedPart } = await vite.ssrLoadModule("/src/time/engine.ts");
const { addDays, addMonths, todayUtc } = await vite.ssrLoadModule("/src/core/dates.ts");

const gridded = JSON.parse(
  await readFile(path.join(root, "public/config/layers/gridded.json"), "utf8"),
).layers;
const raw = new Map(
  Object.values(JSON.parse(await readFile(path.join(root, "research/catalog/products.raw.json"), "utf8")))
    .flat()
    .map((p) => [p.dataset, p]),
);
const portalSrc = path.join(root, "research/source/cwmapping3_4326.min.js");
const portal = existsSync(portalSrc)
  ? (await import("./lib/portal-time.mjs")).loadPortalTime(portalSrc, new Date())
  : null;

const UA = { "User-Agent": "coastwatch-portal-rebuild time check" };
function getMapUrl(layer, dated) {
  const q = new URLSearchParams({
    SERVICE: "WMS",
    VERSION: "1.3.0",
    REQUEST: "GetMap",
    LAYERS: layer.source.layer,
    STYLES: "",
    CRS: "CRS:84",
    BBOX: "-180,-90,180,90",
    WIDTH: "64",
    HEIGHT: "32",
    FORMAT: "image/png",
    TRANSPARENT: "true",
    ...dated.params,
  });
  return `${layer.source.base}${dated.path}?${q}`;
}
async function ok(url) {
  try {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30_000) });
    const type = r.headers.get("content-type") ?? "";
    await r.arrayBuffer();
    return r.ok && type.startsWith("image/");
  } catch {
    return false;
  }
}
/** Parse the portal's "path?&TIME=...&" string into our DatedPart shape. */
function portalPart(url) {
  const [p, q = ""] = url.split("?");
  const params = {};
  for (const kv of q.split("&")) if (kv.startsWith("TIME=")) params.TIME = kv.slice(5);
  return { path: p, params };
}

// One product per code, preferring active ones on coastwatch.noaa.gov.
const pick = new Map();
for (const l of gridded) {
  const code = l.source.time?.code;
  if (!code || l.source.type !== "thredds-wms" || l.status !== "active" || code === "f" || code === "z")
    continue;
  if (
    !pick.has(code) ||
    (!pick.get(code).source.base.includes("coastwatch.noaa.gov") &&
      l.source.base.includes("coastwatch.noaa.gov"))
  )
    pick.set(code, l);
}
// Weekly/monthly products need several candidates; add a second sample for the codes where we diverge.
const extra = { w: 1, m: 1, x: 1, N: 0, S: 0, o: 0 };
for (const [code, n] of Object.entries(extra)) {
  const more = gridded
    .filter((l) => l.source.time?.code === code && l.status === "active" && l !== pick.get(code))
    .slice(0, n);
  more.forEach((l, i) => pick.set(`${code}#${i + 2}`, l));
}

const today = todayUtc();
const stepBack = (code, d, i) =>
  ["m", "o", "S", "g"].includes(code)
    ? addMonths(d, -i)
    : code === "v"
      ? `${Number(d.slice(0, 4)) - i}-06-15`
      : addDays(d, -i * (["w", "x"].includes(code) ? 7 : code === "N" ? 8 : 1));
const rows = [];
for (const [key, layer] of [...pick.entries()].sort()) {
  const code = layer.source.time.code;
  let found = null;
  for (let i = 1; i <= 12 && !found; i++) {
    const date = stepBack(code, today, i);
    const ours = buildDatedPart(layer.source.time, date, "12:00");
    if (ours && (await ok(getMapUrl(layer, ours)))) found = { date, ours };
  }
  let portalResult = "n/a";
  if (found && portal) {
    const r = portal(raw.get(layer.legacyId), found.date, "12", "00");
    if (r.error) portalResult = `throws: ${r.error}`;
    else {
      const pp = portalPart(r.url);
      if (pp.path === found.ours.path && JSON.stringify(pp.params) === JSON.stringify(found.ours.params))
        portalResult = "same URL";
      else
        portalResult = (await ok(getMapUrl(layer, pp)))
          ? `differs, also loads: ${pp.path}`
          : `differs, FAILS: ${pp.path}${pp.params.TIME ? ` TIME=${pp.params.TIME}` : ""}`;
    }
  }
  const row = {
    key,
    id: layer.id,
    code,
    date: found?.date ?? "—",
    ours: found
      ? found.ours.path + (found.ours.params.TIME ? ` TIME=${found.ours.params.TIME}` : "")
      : "no date found in 12 steps",
    portal: portalResult,
  };
  rows.push(row);
  console.log(
    `${key.padEnd(5)} ${row.id.padEnd(26)} ${row.date}  ${found ? "OK " : "MISS"}  portal: ${portalResult}`,
  );
}
await vite.close();
await mkdir(path.join(root, "reports"), { recursive: true });
const md = [
  "# Time engine: live check",
  "",
  `Run ${new Date().toISOString()} by \`node scripts/check-time-live.mjs\`. For each time code, the most recent date whose file loads (WMS GetMap → PNG) using our engine's URL, and what the original portal's createFilename() builds for the same date.`,
  "",
  "| Code | Layer | Latest date found | Our path | Original portal |",
  "|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.code} | ${r.id} | ${r.date} | \`${r.ours}\` | ${r.portal} |`),
  "",
];
await writeFile(path.join(root, "reports/time-live.md"), md.join("\n"));
