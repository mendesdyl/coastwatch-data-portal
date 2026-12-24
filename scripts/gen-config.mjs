#!/usr/bin/env node
// Generates public/config/layers/{gridded,swaths}.json from research/catalog/*.raw.json
// (written by scripts/extract-catalog.mjs), then applies scripts/config-overrides.json
// scripts/config-versions.json (product version and data type) and
// scripts/config-fallbacks.json (stand-in services).
// Deterministic: same input → byte-identical output, so diffs show real catalog changes.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const out = path.join(root, "public", "config", "layers");

/** Portal category → our group id. Groups are titled and ordered in layertree.json. */
export const GROUPS = {
  SeaSurfaceTemperature: "sst",
  OceanColor: "ocean-color",
  OceanWinds: "winds",
  HeatContent: "heat-content",
  Models: "models",
  Altimetry: "altimetry",
  SeaScapes: "seascapes",
  SpecialImagery: "imagery",
  Salinity: "salinity",
  Ice: "ice",
};

/** Native step per time code (ISO-8601), used by the date bar. */
export const STEPS = {
  d: "P1D",
  p: "P1D",
  b: "P1D",
  e: "P1D",
  c: "P1D",
  f: "P1D",
  z: "P1D",
  T: "P1D",
  u: "P1D",
  y: "P1D",
  t: "PT10M",
  h: "PT1H",
  w: "P7D",
  x: "P7D",
  N: "P8D",
  m: "P1M",
  g: "P1M",
  o: "P1M",
  S: "P1M",
  v: "P1Y",
};

/**
 * Native step of a product. `t` and `h` products are sub-daily only when their file name carries the
 * hour: the LEO L3S composites (ACSPO*L3S) are code `t` but one file per day at a fixed 12:00 (fileBase
 * `<fbftag>120000-...`, file format `YYYYMMDD`), so a time of day would change nothing.
 */
export function stepFor(code, file) {
  const step = STEPS[code] ?? "P1D";
  if ((code === "t" || code === "h") && !/HH/.test(file ?? "")) return "P1D";
  return step;
}

/** camelCase → kebab-case, splitting only at lower→Upper so acronyms and numbers stay whole. */
export function kebab(id) {
  return id
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const isUrl = (s) => typeof s === "string" && /^https?:\/\//.test(s);
const num = (s) => (s === "" || s == null || Number.isNaN(Number(s)) ? undefined : Number(s));
const clean = (o) => {
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (
      v === undefined ||
      v === "" ||
      (v && typeof v === "object" && !Array.isArray(v) && !Object.keys(clean(v)).length)
    )
      delete o[k];
  }
  return o;
};

export function statusOf(title) {
  if (/\bended\b/i.test(title)) return "ended";
  if (/\bTEST\b|\bexperimental\b/i.test(title)) return "test";
  return "active";
}

function htmlToText(html) {
  return String(html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

export function sampleImage(html) {
  const m = /<img[^>]+src\s*=\s*["']([^"']+)["']/i.exec(String(html ?? ""));
  if (!m) return undefined;
  try {
    return new URL(m[1], "https://coastwatch.noaa.gov/cw_html/").href;
  } catch {
    return undefined;
  }
}

/** Split the portal's wmsString into the layer name, our params and an explicit STYLES. */
export function parseWms(wmsString) {
  const params = {};
  let layer = "";
  let styles;
  for (const kv of wmsString.split("&")) {
    if (!kv) continue;
    const i = kv.indexOf("=");
    const k = i < 0 ? kv : kv.slice(0, i);
    const v = i < 0 ? "" : kv.slice(i + 1);
    const K = k.toUpperCase();
    if (K === "LAYERS") layer = v;
    else if (K === "STYLES") styles = v;
    // Set by the tile source / per request, or meaningless for tiles.
    else if (
      ["SERVICE", "VERSION", "REQUEST", "CRS", "SRS", "MAXRESOLUTION", "BBOX", "WIDTH", "HEIGHT"].includes(K)
    )
      continue;
    else if (k) params[K] = v;
  }
  return { layer, params, styles };
}

/** Readable id: the portal id without its trailing time code, kebab-cased. */
export function layerId(dataset) {
  return kebab(dataset.slice(0, -1));
}

/**
 * Credit rules for gridded products, first match wins. The catalog carries no credit text (the original
 * portal shows none per layer), so it is derived from the serving host and the product family
 * (the portal id and THREDDS path). Tested in gen-config.test.mjs; changes show up as diffs in gridded.json.
 */
export const CREDIT_RULES = [
  // Hosts other than CoastWatch THREDDS.
  [/gis\.ngdc\.noaa\.gov/, "NOAA NCEI Earth Observation Group"],
  [/maritimeboundaries\.noaa\.gov/, "NOAA Office of Coast Survey"],
  [/gis\.nnvl\.noaa\.gov/, "NOAA NESDIS NNVL"],
  [/cwcgom\.aoml\.noaa\.gov/, "NOAA AOML"],
  [/opendap\.co-ops\.nos\.noaa\.gov/, "NOAA NOS CO-OPS"],
  [/ncei\.noaa\.gov.*\bncom|us_east/i, "US Navy NCOM via NOAA NCEI"],
  [/ncei\.noaa\.gov.*gfs/i, "NOAA NCEP GFS via NOAA NCEI"],
  [/ncei\.noaa\.gov/, "NOAA NCEI"],
  // CoastWatch THREDDS: by product family (portal id first, then path).
  [/^TurtleWatch/, "NOAA PIFSC TurtleWatch, NOAA Coral Reef Watch"],
  [/^CRW/, "NOAA Coral Reef Watch"],
  [/^MURSST/, "NASA JPL MUR"],
  [/^ghrsstBlendedSTAR/, "NOAA STAR"],
  [/^ghrsstBl/, "NOAA OSPO"],
  [/^ACSPO/, "NOAA STAR ACSPO"],
  [/^SMOS/, "ESA SMOS, NOAA STAR"],
  [/^SMAP/, "NASA SMAP, NOAA STAR"],
  [/^nceiblend/, "NOAA NCEI"],
  [/^metop[ABC]wind/, "EUMETSAT ASCAT, NOAA STAR"],
  [/^scatsatwind/, "ISRO SCATSAT-1, NOAA STAR"],
  [/^(SLA|gos|geocurrent|MESI|acyclonic|cyclonic)/, "NOAA STAR Laboratory for Satellite Altimetry"],
  [/^nrcsSAR/, "Copernicus Sentinel-1 (ESA), NOAA STAR"],
  [/^(OHC|MLD|ISO)\d*[a-z]+(14)?d$/, "NOAA AOML"],
  [/OLCI|^chls3/, "ESA Copernicus Sentinel-3 OLCI, NOAA STAR"],
  [/VIIRS|^chln21|^chln20/, "NOAA STAR Ocean Color Team (VIIRS)"],
];

/** Credit for a catalog product (see CREDIT_RULES); falls back to the CoastWatch program. */
export function creditFor(p) {
  const host = String(p.threddsBase ?? "");
  for (const [re, credit] of CREDIT_RULES) if (re.test(p.dataset) || re.test(host)) return credit;
  return "NOAA CoastWatch";
}

/** Credit rules for KML swath products, by portal id. */
export const SWATH_CREDIT_RULES = [
  [/^l2s1.*nrcs/, "Copernicus Sentinel-1 (ESA), NOAA CoastWatch"],
  [/^l1s2/, "Copernicus Sentinel-2 (ESA), NOAA CoastWatch"],
  [/^l1s3|^s3[ab]sral/, "Copernicus Sentinel-3 (ESA, EUMETSAT), NOAA CoastWatch"],
  [/^poseidon4/, "Copernicus Sentinel-6 (ESA, EUMETSAT, NASA, NOAA), NOAA CoastWatch"],
  [/^swot/, "NASA/CNES SWOT, NOAA CoastWatch"],
  [/^jason3/, "Jason-3 (NASA, CNES, EUMETSAT, NOAA), NOAA CoastWatch"],
  [/^saral/, "ISRO/CNES SARAL, NOAA CoastWatch"],
  [/^cryosat/, "ESA CryoSat-2, NOAA CoastWatch"],
  [/^l2pace|^l1pace/, "NASA PACE, NOAA CoastWatch"],
  [/^l1n(pp|20|21)viirs|viirs/i, "NOAA/NASA VIIRS, NOAA CoastWatch"],
];

export function swathCreditFor(id) {
  for (const [re, credit] of SWATH_CREDIT_RULES) if (re.test(String(id).toLowerCase())) return credit;
  return "NOAA CoastWatch";
}

export function gridded(raw) {
  const layers = [];
  for (const [cat, list] of Object.entries(raw)) {
    for (const p of list) {
      const code = p.dataset.slice(-1);
      const group = GROUPS[cat] ?? kebab(cat);
      const title = p.displayName.trim();
      const time = clean({
        code,
        dir: p.threddsDateDir ?? "",
        file: p.fileBaseFormat ?? "",
        fileBase: p.fileBase,
        step: stepFor(code, p.fileBaseFormat),
      });
      // Keep empty dir/file: the engine relies on them being strings.
      time.dir ??= "";
      time.file ??= "";
      let source;
      let palette = p.palette;
      if (p.wmsString && p.wmsString !== "none") {
        const w = parseWms(p.wmsString);
        let styleSyntax = "boxfill";
        if (w.styles) {
          const [syntax, pal] = w.styles.split("/");
          styleSyntax = syntax;
          if (pal) palette = pal;
        }
        source = {
          type: "thredds-wms",
          base: p.threddsBase,
          layer: w.layer,
          params: w.params,
          styleSyntax,
          time,
        };
      } else {
        // threddsBase + IsString is a full export URL with a query; split it into url + params.
        const full = p.threddsBase + String(p.IsString ?? "");
        const q = full.indexOf("?");
        const params = {};
        for (const kv of (q < 0 ? "" : full.slice(q + 1)).split("&")) {
          if (!kv) continue;
          const i = kv.indexOf("=");
          const k = i < 0 ? kv : kv.slice(0, i);
          if (k.toLowerCase() === "time") continue; // added per date by the engine
          params[k] = i < 0 ? "" : decodeURIComponent(kv.slice(i + 1));
        }
        source = { type: "arcgis-image", url: q < 0 ? full : full.slice(0, q), params, time };
      }
      const scale = p.sliderscale === "logarithmic" ? "log" : "linear";
      const min = num(p.datamin);
      const max = num(p.datamax);
      const style =
        min !== undefined && max !== undefined && palette
          ? {
              palette,
              min,
              max,
              scale,
              sliderMin: num(p.scalemin) ?? min,
              sliderMax: num(p.scalemax) ?? max,
              units: p.units ?? "",
            }
          : undefined;
      const fileServer =
        source.type === "thredds-wms"
          ? source.base.replace("/thredds/wms/", "/thredds/fileServer/")
          : undefined;
      const layer = clean({
        id: layerId(p.dataset),
        legacyId: p.dataset,
        title,
        shortTitle: p.shortName?.trim(),
        group,
        kind: source.type === "arcgis-image" ? "imagery" : "data",
        status: statusOf(title),
        description: htmlToText(p.description),
        info: clean({
          url: isUrl(p.infoUrl) ? p.infoUrl : undefined,
          doi: p.doi || undefined,
          sampleImage: sampleImage(p.description),
          metadataUrl: isUrl(p.metadataBase) ? p.metadataBase : undefined,
          coverageUrl: isUrl(p.threddsDODS) ? p.threddsDODS : undefined,
        }),
        source,
        style,
        attribution: creditFor(p),
        legend: isUrl(p.displayLegend) ? { url: p.displayLegend } : undefined,
        data: clean({
          erddapId: p.erddapID || undefined,
          erddapSubset: isUrl(p.ncERDDAP) ? p.ncERDDAP : undefined,
          timeseries: isUrl(p.ncPlotVar) ? p.ncPlotVar : undefined,
          ncss: isUrl(p.ncSubset) ? p.ncSubset : undefined,
          ncssVars: p.ncSubsetVars || undefined,
          wcs: isUrl(p.threddsDODS) ? p.threddsDODS : undefined,
          iso: isUrl(p.metadataBase) ? p.metadataBase : undefined,
          fileServer: fileServer && /coastwatch\.noaa\.gov/.test(fileServer) ? fileServer : undefined,
        }),
      });
      if (layer.style) layer.style.units = p.units ?? "";
      layers.push(layer);
    }
  }
  // Two products can differ only by time code (daily vs monthly); keep the code for those.
  const counts = new Map();
  for (const l of layers) counts.set(l.id, (counts.get(l.id) ?? 0) + 1);
  for (const l of layers) if (counts.get(l.id) > 1) l.id = `${l.id}-${l.legacyId.slice(-1).toLowerCase()}`;
  return layers;
}

export function swaths(raw) {
  return raw.map((s) => {
    const ext = s.urlTemplate.endsWith(".kmz") ? "kmz" : "kml";
    return clean({
      id: `swath-${kebab(s.id)}`,
      legacyId: s.id,
      title: s.label,
      group: "swaths",
      kind: "overlay",
      status: "active",
      attribution: swathCreditFor(s.id),
      source: clean({ type: "kml", url: s.urlTemplate, todayUrl: s.todayUrl ?? undefined, format: ext }),
    });
  });
}

/** Collapse a doubled slash right after the host of every URL string, in place (`host.gov//erddap` -> `host.gov/erddap`). */
export function normaliseUrls(node) {
  if (Array.isArray(node)) {
    node.forEach((v, i) => {
      if (typeof v === "string") node[i] = fixUrl(v);
      else if (v && typeof v === "object") normaliseUrls(v);
    });
  } else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === "string") node[k] = fixUrl(v);
      else if (v && typeof v === "object") normaliseUrls(v);
    }
  }
  return node;
}
const fixUrl = (u) => u.replace(/^(https?:\/\/[^/?#]+)\/{2,}/, "$1/");

export function applyOverrides(layers, overrides) {
  const merge = (a, b) => {
    for (const [k, v] of Object.entries(b)) {
      if (v === null) delete a[k];
      else if (v && typeof v === "object" && !Array.isArray(v) && a[k] && typeof a[k] === "object")
        merge(a[k], v);
      else a[k] = v;
    }
    return a;
  };
  const byLegacy = new Map(layers.map((l) => [l.legacyId, l]));
  const unknown = Object.keys(overrides).filter((k) => !byLegacy.has(k));
  for (const [k, v] of Object.entries(overrides)) if (byLegacy.has(k)) merge(byLegacy.get(k), v);
  return unknown;
}

/** Add `version` and `dataType` from config-versions.json (`evidence` is for reviewers, not published). */
export function applyVersions(layers, { layers: versions }) {
  const byId = new Map(layers.map((l) => [l.id, l]));
  const unknown = Object.keys(versions).filter((id) => !byId.has(id));
  if (unknown.length) throw new Error(`config-versions.json names unknown ids: ${unknown.join(", ")}`);
  for (const [id, { version, dataType }] of Object.entries(versions))
    Object.assign(byId.get(id), clean({ version, dataType }));
}

/** The title without "v<version>": it leaves its bracketed list, and an emptied bracket goes too. */
export function stripVersion(title, version) {
  if (!version) return title;
  const tag = `v${version}`.toLowerCase();
  return title.replace(/(\s*)\(([^()]*)\)/g, (whole, space, inner) => {
    const parts = inner.split(",");
    const kept = parts.filter((p) => p.trim().toLowerCase() !== tag);
    if (kept.length === parts.length) return whole;
    return kept.length ? `${space}(${kept.join(",").trim()})` : "";
  });
}

/**
 * Take the version out of the titles of layers that carry it in `version`. Layers that would then share
 * a title keep theirs; ids in `keep` (an override set their title) are left alone.
 */
export function stripTitleVersions(layers, keep = new Set()) {
  const next = layers.map((l) => (keep.has(l.id) ? l.title : stripVersion(l.title, l.version)));
  const count = new Map();
  for (const t of next) count.set(t, (count.get(t) ?? 0) + 1);
  layers.forEach((l, i) => {
    if (count.get(next[i]) === 1) l.title = next[i];
  });
}

/** Spellings of one unit, as layers (`style.units`) and services write it. */
const UNIT_NAMES = [
  ["K", "Kelvin"],
  ["°C", "degrees Celsius", "deg C"],
  ["°C-weeks", "degrees Celsius"], // the portal labels degree heating weeks "degrees Celsius"
  ["PSU", "psu"],
  ["m", "meters"],
  ["m/s", "meters"], // the portal labels geostrophic velocities "meters"
  ["mg/m³", "mg/l", "mg m-3"], // the portal's label; its chlorophyll numbers are mg per cubic metre
  ["m^-1"],
];

/** How to turn a service's values into the layer's units: undefined = as they are. Throws if unknown. */
export function unitsFor(serviceUnits, layerUnits) {
  if (serviceUnits === layerUnits) return undefined;
  if (UNIT_NAMES.some((names) => names.includes(serviceUnits) && names.includes(layerUnits)))
    return undefined;
  if (serviceUnits === "°C" && ["K", "Kelvin"].includes(layerUnits)) return { offset: 273.15 };
  if (serviceUnits === "K" && ["°C", "degrees Celsius", "deg C"].includes(layerUnits))
    return { offset: -273.15 };
  throw new Error(`no units conversion from "${serviceUnits}" to "${layerUnits}"`);
}

/**
 * Add `fallbacks` and `statusNote`s from config-fallbacks.json. `layers` maps a layer id to product
 * keys (or `{ use, ...overrides }`); `serviceUnits` of a product becomes `source.units`.
 */
export function applyFallbacks(layers, { products, layers: chains, notes = {} }) {
  const byId = new Map(layers.map((l) => [l.id, l]));
  const unknown = [...Object.keys(chains), ...Object.keys(notes)].filter((id) => !byId.has(id));
  if (unknown.length) throw new Error(`config-fallbacks.json names unknown ids: ${unknown.join(", ")}`);
  for (const [id, chain] of Object.entries(chains)) {
    const layer = byId.get(id);
    layer.fallbacks = chain.map((entry) => {
      const { use, ...overrides } = typeof entry === "string" ? { use: entry } : entry;
      if (!products[use]) throw new Error(`config-fallbacks.json: ${id} uses unknown product ${use}`);
      const { serviceUnits, ...fallback } = JSON.parse(JSON.stringify(products[use]));
      Object.assign(fallback, overrides);
      if (serviceUnits) {
        const units = unitsFor(serviceUnits, layer.style?.units);
        if (units) fallback.source.units = units;
      }
      return fallback;
    });
  }
  for (const [id, note] of Object.entries(notes)) byId.get(id).statusNote = note;
}

/** Build both layer files in memory: { "gridded.json": doc, "swaths.json": doc }. */
export async function generate() {
  const read = async (f) => JSON.parse(await readFile(path.join(root, "research", "catalog", f), "utf8"));
  const overrides = JSON.parse(
    await readFile(path.join(root, "scripts", "config-overrides.json"), "utf8"),
  ).layers;
  const g = gridded(await read("products.raw.json"));
  const s = swaths(await read("swaths.raw.json"));
  normaliseUrls(g);
  normaliseUrls(s);
  const unknown = [...applyOverrides(g, overrides), ...applyOverrides(s, overrides)].filter(
    (k) => !g.some((l) => l.legacyId === k) && !s.some((l) => l.legacyId === k),
  );
  if (unknown.length)
    throw new Error(`config-overrides.json names unknown ids: ${[...new Set(unknown)].join(", ")}`);
  applyVersions(
    [...g, ...s],
    JSON.parse(await readFile(path.join(root, "scripts", "config-versions.json"), "utf8")),
  );
  const titled = [...g, ...s].filter((l) => overrides[l.legacyId]?.title);
  stripTitleVersions([...g, ...s], new Set(titled.map((l) => l.id)));
  applyFallbacks(
    [...g, ...s],
    JSON.parse(await readFile(path.join(root, "scripts", "config-fallbacks.json"), "utf8")),
  );
  const ids = new Set();
  for (const l of [...g, ...s]) {
    if (ids.has(l.id)) throw new Error(`generated id collision: ${l.id}`);
    ids.add(l.id);
  }
  const note =
    "GENERATED by scripts/gen-config.mjs from research/catalog. Edit scripts/config-overrides.json instead.";
  const doc = (layers) => ({ $schema: "../../../schemas/layers.schema.json", $comment: note, layers });
  return { "gridded.json": doc(g), "swaths.json": doc(s) };
}

export const serialize = (doc) => JSON.stringify(doc, null, 2) + "\n";

async function main() {
  const files = await generate();
  await mkdir(out, { recursive: true });
  for (const [name, doc] of Object.entries(files)) {
    await writeFile(path.join(out, name), serialize(doc));
    console.log(`${name}: ${doc.layers.length} layers`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`)
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
