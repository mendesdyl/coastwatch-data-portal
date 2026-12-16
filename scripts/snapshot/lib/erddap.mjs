// ERDDAP coverage: each dataset's newest time, read from ERDDAP's own `allDatasets` table (one request per
// host). Pure: no network, no file access.

/** `<root>griddap/<id>` or `<root>tabledap/<id>` → root (ends with "/") and id; null for anything else. */
export function splitErddapUrl(url) {
  const m = /^(https?:\/\/[^?#]*?\/)(?:griddap|tabledap)\/([^/?#.]+)/.exec(url);
  return m ? { root: m[1], id: m[2] } : null;
}

/**
 * The ERDDAP datasets the layer configs use, grouped by server: every ERDDAP URL in a layer's `data`
 * (`timeseries`, `erddapSubset`, ...) plus `data.erddapId`, which lives on the server of the layer's subset
 * template, else on `erddapBase` (app.json, ".../erddap/griddap/").
 * @param {{ data?: Record<string, unknown> }[]} layers
 * @param {string | undefined} erddapBase
 * @returns {Map<string, Set<string>>} root (e.g. "https://coastwatch.noaa.gov/erddap/") → dataset ids
 */
export function erddapDatasetsByHost(layers, erddapBase) {
  const out = new Map();
  const add = (root, id) => {
    if (!out.has(root)) out.set(root, new Set());
    out.get(root).add(id);
  };
  const baseRoot = erddapBase
    ? /^(https?:\/\/.*\/)(?:griddap|tabledap)\/?$/.exec(erddapBase)?.[1]
    : undefined;
  for (const layer of layers) {
    const data = layer.data ?? {};
    for (const v of Object.values(data)) {
      const hit = typeof v === "string" ? splitErddapUrl(v) : null;
      if (hit) add(hit.root, hit.id);
    }
    if (typeof data.erddapId === "string" && data.erddapId) {
      const sub = typeof data.erddapSubset === "string" ? splitErddapUrl(data.erddapSubset) : null;
      const root = sub?.root ?? baseRoot;
      if (root) add(root, data.erddapId);
    }
  }
  return out;
}

/** The one request per server: dataset id, newest time and average time step. */
export const allDatasetsUrl = (root) => `${root}tabledap/allDatasets.csv?datasetID,maxTime,timeSpacing`;

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/**
 * `allDatasets.csv?datasetID,maxTime,timeSpacing` → id → `{ maxTime, timeSpacing? }`. The second line is
 * units; datasets without a time axis (empty maxTime) are left out. `timeSpacing` is ERDDAP's average step in
 * whole seconds (rounded down), omitted when ERDDAP gives NaN. Throws when the text is not that table (an
 * HTML error page served with 200, for one).
 * @returns {Map<string, { maxTime: string, timeSpacing?: number }>}
 */
export function parseAllDatasets(csv) {
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines[0]?.trim() !== "datasetID,maxTime,timeSpacing") throw new Error("not an allDatasets table");
  const out = new Map();
  for (const line of lines.slice(2)) {
    const [id, maxTime, spacing] = line.split(",").map((s) => s.trim());
    if (!id || !maxTime || !ISO.test(maxTime)) continue;
    const step = Number(spacing);
    out.set(id, {
      maxTime,
      ...(spacing && Number.isFinite(step) && step > 0 ? { timeSpacing: Math.floor(step) } : {}),
    });
  }
  return out;
}

/**
 * The next `datasets` table. Per server: a reply (`fresh` has a Map) gives each id its new entry, and an id
 * the reply lacks keeps its previous one (ERDDAP lists only the datasets it has loaded, so a restarting
 * server answers with a few); a failed server (`fresh` null) keeps all its previous entries. An id on two
 * servers keeps the older maxTime, so a link built from it never asks either for too new a date.
 * @param {Map<string, Set<string>>} byHost
 * @param {Map<string, Map<string, { maxTime: string, timeSpacing?: number }> | null>} fresh  root → parsed reply, or null when it failed
 * @param {Record<string, { maxTime: string, timeSpacing?: number }>} prev
 */
export function mergeErddap(byHost, fresh, prev) {
  const datasets = {};
  let updated = 0;
  let kept = 0;
  let missing = 0;
  for (const [root, ids] of byHost) {
    const reply = fresh.get(root) ?? null;
    for (const id of ids) {
      const next = reply?.get(id);
      const entry = next ?? prev[id];
      if (!entry) {
        missing++;
        continue;
      }
      if (next) updated++;
      else kept++;
      const other = datasets[id];
      if (!other || entry.maxTime < other.maxTime) datasets[id] = entry;
    }
  }
  const sorted = Object.fromEntries(Object.entries(datasets).sort(([a], [b]) => a.localeCompare(b)));
  return { datasets: sorted, updated, kept, missing };
}
