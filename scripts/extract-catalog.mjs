#!/usr/bin/env node
// Extracts the NOAA CoastWatch Data Portal's layer catalog from its live JS so the
// rebuild can be driven by JSON instead of hand-copied values.
//
// Usage:
//   node scripts/extract-catalog.mjs            # download sources, then extract
//   node scripts/extract-catalog.mjs --offline  # reuse research/source/* already on disk
//
// Outputs (research/catalog/):
//   products.raw.json   every gridded product exactly as the portal defines it (165 at time of research)
//   swaths.raw.json     the 27 daily L1/L2/altimetry KML overlays (URL parts per layer)
//   inventory.md        one table row per product, for humans
//
// Source files are saved to research/source/ (keep that folder out of git).

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

const BASE = "https://coastwatch.noaa.gov/cw_html/";
const FILES = {
  "cwViewer.html": BASE + "cwViewer.html",
  "data3.min.js": BASE + "cw_spt/aio/js/data3.min.js",
  "cwmapping3_4326.min.js": BASE + "cw_spt/aio/js/cwmapping3_4326.min.js",
  "toolList.js": BASE + "cw_spt/aio/js/toolList.js",
  "productlist.js": BASE + "cw_spt/aio/js/productlist.js",
  "chart.js": BASE + "cw_spt/aio/js/chart.js",
  "chart_vars.js": BASE + "cw_spt/aio/js/chart_vars.js",
  "sectorLookup.js": BASE + "cw_spt/aio/js/sectorLookup.js",
  "download_dragndrop.js": BASE + "cw_spt/aio/js/download_dragndrop.js",
  "modal_script.js": BASE + "cw_spt/aio/js/modal_script.js",
};

const root = process.cwd();
const srcDir = path.join(root, "research", "source");
const outDir = path.join(root, "research", "catalog");
const offline = process.argv.includes("--offline");

// Last character of a product id selects how the portal builds the file name for a date.
// See RESEARCH.md, "Time templates".
const TEMPORAL = {
  d: "daily", p: "daily (JJJ in name)", t: "granule/time of day (HH, mm)", h: "hourly (HH)",
  x: "weekly (JJJ..JJJ+6)", w: "weekly (getSWeek)", m: "monthly (getSMonth)",
  o: "monthly (getEcnMonth)", v: "annual", g: "monthly (YYYY MM DD)", e: "daily (YYYY JJJ)",
  c: "two-day (date + next day)", b: "daily (YYYYMMDD twice)", T: "aggregation, &TIME=",
  N: "8-day NASA week, &TIME=", S: "mid-month, &TIME=", f: "high-res sectors (catalog scrape)",
  z: "no file; ArcGIS service (IsString)", y: "directory only",
};

async function getSources() {
  await mkdir(srcDir, { recursive: true });
  for (const [name, url] of Object.entries(FILES)) {
    const dest = path.join(srcDir, name);
    if (offline) {
      if (!existsSync(dest)) throw new Error(`--offline but ${dest} is missing`);
      continue;
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
    await writeFile(dest, await res.text());
    console.log(`saved ${name}`);
  }
}

function evalProducts(js) {
  // data3.min.js is a list of top-level assignments ending in `product={...}`.
  const ctx = vm.createContext({});
  vm.runInContext(js, ctx, { timeout: 5000 });
  if (!ctx.product || typeof ctx.product !== "object") {
    throw new Error("`product` not found after evaluating data3.min.js");
  }
  return JSON.parse(JSON.stringify(ctx.product));
}

function evalArray(js, name) {
  const m = js.match(new RegExp(`var ${name}=new Array\\(([\\s\\S]*?)\\);`));
  if (!m) return null;
  return vm.runInNewContext(`[${m[1]}]`, {}, { timeout: 1000 });
}

function host(u) {
  try { return new URL(u).host; } catch { return ""; }
}

async function main() {
  await getSources();
  await mkdir(outDir, { recursive: true });

  const data3 = await readFile(path.join(srcDir, "data3.min.js"), "utf8");
  const products = evalProducts(data3);
  await writeFile(path.join(outDir, "products.raw.json"), JSON.stringify(products, null, 2));

  const mapping = await readFile(path.join(srcDir, "cwmapping3_4326.min.js"), "utf8");
  const ids = evalArray(mapping, "layerMapL1") ?? [];
  const cols = {
    url: evalArray(mapping, "sensorURLGranule"),
    addon: evalArray(mapping, "sensorAddonGranule"),
    today: evalArray(mapping, "sensorTodayGranule"),
    ext: evalArray(mapping, "kmlextGranule"),
    label: evalArray(mapping, "sensorTextGranule"),
  };
  const swaths = ids.map((id, i) => ({
    id,
    label: cols.label?.[i]?.trim() ?? "",
    // Dated file: url + YYYYMMDD + addon + "." + ext.  Today: url + today + ext.
    urlTemplate: `${cols.url?.[i] ?? ""}{YYYYMMDD}${cols.addon?.[i] ?? ""}.${cols.ext?.[i] ?? "kml"}`,
    todayUrl: cols.today?.[i] ? `${cols.url[i]}${cols.today[i]}${cols.ext[i]}` : null,
  }));
  await writeFile(path.join(outDir, "swaths.raw.json"), JSON.stringify(swaths, null, 2));

  const rows = [
    "| Category | id | Name | Time code | Host | ERDDAP id | Units | Palette | Range | Scale | Time series |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
  ];
  let n = 0;
  const codeCounts = {};
  for (const [cat, list] of Object.entries(products)) {
    for (const p of list) {
      n++;
      const code = p.dataset.slice(-1);
      codeCounts[code] = (codeCounts[code] ?? 0) + 1;
      const ts = /^https?:/.test(p.ncPlotVar ?? "") ? "yes" : "";
      const cell = (v) => String(v ?? "").replaceAll("|", "/");
      rows.push(`| ${[cat, p.dataset, p.displayName, `${code} (${TEMPORAL[code] ?? "?"})`, host(p.threddsBase),
        p.erddapID, p.units, p.palette, `${p.datamin}–${p.datamax}`, p.sliderscale, ts].map(cell).join(" | ")} |`);
    }
  }
  const header = [
    "# CoastWatch portal product inventory",
    "",
    `Generated ${new Date().toISOString()} from data3.min.js: ${n} products, ${swaths.length} swath overlays.`,
    "",
    "Time-code counts: " + Object.entries(codeCounts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(", "),
    "",
  ];
  await writeFile(path.join(outDir, "inventory.md"), header.concat(rows).join("\n") + "\n");
  console.log(`products: ${n} in ${Object.keys(products).length} categories; swaths: ${swaths.length}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
