#!/usr/bin/env node
// Snapshot writer (pnpm snapshot): fetches what the browser can't (no CORS) and writes public/snapshots/.
// Every source is independent: a failure is logged, recorded in index.json and the previous file is kept.
//   --only=latest,coverage,slots,sectors,ndbc,epa,sdd,series,nhc,fire,erddap   run some sources
//   --budget=<seconds>                             stop starting new requests after this long (default 1200)
//   --layers=<n>                                   only the first n gridded layers (quick local runs)
//   --sector-days=<n>                              dates kept per sector file (default 14)
//   --slot-days=<n>                                days kept in slots.json (default app.json snapshots.slotDays, 10)
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createHttp } from "./lib/http.mjs";
import { mapUrlBuilder } from "./lib/mapUrl.mjs";
import { createStore } from "./lib/store.mjs";
import { dirLister, latestSource, sectorsSource } from "./sources/gridded.mjs";
import { coverageSource } from "./sources/coverage.mjs";
import { slotsSource } from "./sources/slots.mjs";
import { epaSource, sddSource, seriesSource } from "./sources/points.mjs";
import { fireSource, ndbcSource, nhcSource } from "./sources/hazards.mjs";
import { erddapSource } from "./sources/erddap.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v = "1"] = a.replace(/^--/, "").split("=");
    return [k, v];
  }),
);
const sources = [
  latestSource,
  coverageSource,
  slotsSource,
  sectorsSource,
  ndbcSource,
  epaSource,
  sddSource,
  seriesSource,
  nhcSource,
  fireSource,
  erddapSource,
];
const only = args.only ? new Set(args.only.split(",")) : null;
for (const name of only ?? []) {
  if (!sources.some((s) => s.name === name)) throw new Error(`unknown source "${name}"`);
}

const started = Date.now();
const deadline = started + Number(args.budget ?? process.env.SNAPSHOT_BUDGET_S ?? 1200) * 1000;
const now = new Date().toISOString();
const store = createStore(path.join(root, "public/snapshots"));
const prevIndex = (await store.readJson("index.json")) ?? { files: {} };
const files = { ...prevIndex.files };
const log = (m) => console.log(m);

const gridded = JSON.parse(
  await readFile(path.join(root, "public/config/layers/gridded.json"), "utf8"),
).layers;
const layers = gridded
  .filter((l) => l.source.type === "thredds-wms")
  .slice(0, Number(args.layers) || Infinity);

const imagery = JSON.parse(
  await readFile(path.join(root, "public/config/layers/imagery.json"), "utf8"),
).layers;

const http = createHttp();
const appConfig = JSON.parse(await readFile(path.join(root, "public/config/app.json"), "utf8"));

const layerDir = path.join(root, "public/config/layers");
const configLayers = [];
for (const f of (await readdir(layerDir)).filter((n) => n.endsWith(".json")).sort()) {
  configLayers.push(...(JSON.parse(await readFile(path.join(layerDir, f), "utf8")).layers ?? []));
}

const ctx = {
  store,
  index: files,
  http,
  /** Catalog listings, shared by every source so a folder is fetched once per run. */
  listing: dirLister(http),
  layers,
  /** Imagery layers whose source names a CORS-readable date listing (OCView). */
  imageryLayers: imagery.filter((l) => l.source?.latest?.listing),
  /** Every layer of every public/config/layers file (the ERDDAP links). */
  configLayers,
  erddapBase: appConfig.erddapBase,
  /** (layer, date, time) → address of a small map in the app's own style, or null. */
  mapUrl: await mapUrlBuilder(root, appConfig),
  today: now.slice(0, 10),
  sectorDays: Number(args["sector-days"] ?? 14),
  slotDays: Number(args["slot-days"] ?? appConfig.snapshots?.slotDays ?? 10),
  expired: () => Date.now() > deadline,
  log,
  /** Runs one output file's job. Success writes it; failure logs, records `ok: false` and keeps the old file. */
  async attempt(file, job) {
    try {
      const r = await job();
      let generated = now;
      if (r.binary) {
        if (!r.written) generated = files[file]?.generated ?? now;
      } else {
        generated = (await store.writeJson(file, r.body, now, { compact: r.compact })).generated;
      }
      files[file] = { generated, ok: true, ...(r.note ? { note: r.note } : {}) };
      log(`ok    ${file}: ${r.note ?? ""}`);
    } catch (e) {
      const note = e instanceof Error ? e.message : String(e);
      files[file] = { generated: files[file]?.generated ?? now, ok: false, note };
      log(`FAIL  ${file}: ${note} (previous file kept)`);
    }
  },
};

for (const s of sources) {
  if (only && !only.has(s.name)) continue;
  log(`-- ${s.name}`);
  try {
    await s.run(ctx);
  } catch (e) {
    // attempt() catches job errors; this only guards a source's own setup code.
    log(`FAIL  ${s.name}: ${e instanceof Error ? e.message : e}`);
  }
}

const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
const { written } = await store.writeJson("index.json", { files: sorted }, now);
const bad = Object.values(files).filter((f) => !f.ok).length;
log(
  `done in ${Math.round((Date.now() - started) / 1000)}s: ${ctx.http.stats.requests} requests, ${Math.round(ctx.http.stats.bytes / 1024)} KiB, ${bad} failing files${written ? "" : ", no changes"}`,
);
if (bad > 0 && bad === Object.keys(files).length) process.exitCode = 1;
