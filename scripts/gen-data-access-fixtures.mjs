#!/usr/bin/env node
// Records what the ORIGINAL portal builds for downloads, into src/services/fixtures/data-access-urls.json.
// The real functions are run in a vm with stubbed globals:
//   - downloadData() / buildBox() from cwmapping3_4326.min.js: fileServer and NCSS URLs
//   - openERDDAP() from chart_vars.js: the ERDDAP subset URL (single date and range)
// The file name each of them uses comes from the original createFilename() (scripts/lib/portal-time.mjs).
// dataAccess.test.ts compares our builders with this file; CI has no research/source/.
//
//   node scripts/gen-data-access-fixtures.mjs
process.env.TZ = "America/New_York";
const { readFile, writeFile, mkdir } = await import("node:fs/promises");
const path = await import("node:path");
const vm = await import("node:vm");
const { loadPortalTime, extractFunction } = await import("./lib/portal-time.mjs");

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const NOW = "2026-12-14T17:00:00Z";
export const DATES = ["2024-02-29", "2025-06-15", "2026-01-08", "2026-12-10"];
const RANGE_END_DAYS = 3;
/** [north, west, south, east], the original's USERextent order. */
const USER_EXTENT = ["41.5", "-72.25", "35", "-64.5"];

const mapping = await readFile(path.join(root, "research/source/cwmapping3_4326.min.js"), "utf8");
// chart_vars.js is not minified: whole-line comments hold stray braces, so drop them before extracting.
const chartVars = (await readFile(path.join(root, "research/source/chart_vars.js"), "utf8"))
  .split("\n")
  .filter((l) => !l.trim().startsWith("//"))
  .join("\n");
const data3 = await readFile(path.join(root, "research/source/data3.min.js"), "utf8");
const raw = JSON.parse(await readFile(path.join(root, "research/catalog/products.raw.json"), "utf8"));
const products = Object.values(raw).flat();
const createFilename = loadPortalTime(
  path.join(root, "research/source/cwmapping3_4326.min.js"),
  new Date(NOW),
);

// ncssService is defined in data3.min.js; reuse the original's text.
const ncssService = /var ncssService="([^"]*)"/.exec(data3)?.[1];
if (!ncssService) throw new Error("ncssService not found");

function downloadRunner() {
  const captured = [];
  const ctx = vm.createContext({
    productLayerStore: [],
    d: { YYYY: "2000", MM: "01", DD: "01" },
    USERextent: [...USER_EXTENT],
    ncssService,
    downloadDataType: 1,
    flagDownloadData: 1,
    activeMapLayer: null,
    isDefined: (x) => x !== undefined,
    alert: (m) => captured.push({ alert: m }),
    addDownload: (u) => captured.push({ url: u }),
    download: (f, u) => captured.push({ url: u }),
  });
  vm.runInContext(
    extractFunction(mapping, "getTimestamp") + "\n" + extractFunction(mapping, "downloadData"),
    ctx,
  );
  return (layer, type) => {
    captured.length = 0;
    ctx.productLayerStore = [layer];
    ctx.downloadDataType = type;
    ctx.downloadData(layer.id);
    return captured[0]?.url ?? null;
  };
}

function erddapRunner() {
  const captured = [];
  const ctx = vm.createContext({
    console: { log() {} },
    product: raw,
    categories: Object.keys(raw),
    categoriesMap: Object.fromEntries(Object.keys(raw).map((k) => [k, k])),
    chartproduct: {},
    USERextent: [...USER_EXTENT],
    WMTSextent: [],
    activeStartDate: "",
    activeEndDate: null,
    k: 0,
    j: 0,
    $: (sel) => ({ val: () => (sel === "#startdate" ? ctx.activeStartDate : ctx.activeEndDate) }),
    moment: (s) => ({ subtract: () => ({ toDate: () => new Date(`${s}T12:00:00`) }) }),
    prompt: () => {},
    updateStatus: () => {},
    addDownload: (u) => captured.push(u),
  });
  vm.runInContext(
    extractFunction(mapping, "formatDate") +
      "\n" +
      extractFunction(mapping, "setTodayDate") +
      "\n" +
      extractFunction(chartVars, "openERDDAP"),
    ctx,
  );
  return (legacyId, start, end) => {
    captured.length = 0;
    ctx.activeStartDate = start;
    ctx.activeEndDate = end;
    ctx.openERDDAP(legacyId);
    return captured[0] ?? null;
  };
}

const runDownload = downloadRunner();
const runErddap = erddapRunner();
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

const cases = [];
for (const p of products) {
  for (const date of DATES) {
    const f = createFilename(p, date, "18", "30");
    const file = f.error ? null : (f.url ?? null);
    const layer = { id: p.dataset, threddsBase: p.threddsBase, file, ncSubsetVars: p.ncSubsetVars };
    const safe = (fn) => {
      try {
        return fn();
      } catch (e) {
        return { error: String(e.message ?? e) };
      }
    };
    const end = addDays(date, RANGE_END_DAYS);
    cases.push({
      id: p.dataset,
      date,
      end,
      file,
      fileServer: file === null ? null : safe(() => runDownload(layer, 1)),
      ncss: file === null ? null : safe(() => runDownload(layer, 2)),
      erddap: p.ncERDDAP ? safe(() => runErddap(p.dataset, date, null)) : null,
      erddapRange: p.ncERDDAP ? safe(() => runErddap(p.dataset, date, end)) : null,
    });
  }
}
await mkdir(path.join(root, "src/services/fixtures"), { recursive: true });
const out = {
  $comment:
    "GENERATED by scripts/gen-data-access-fixtures.mjs from the original portal's downloadData() and openERDDAP().",
  now: NOW,
  timezone: process.env.TZ,
  userExtentNWSE: USER_EXTENT,
  cases,
};
await writeFile(
  path.join(root, "src/services/fixtures/data-access-urls.json"),
  JSON.stringify(out).replace(/\},\{/g, "},\n{") + "\n",
);
console.log(`${cases.length} cases for ${products.length} products`);
