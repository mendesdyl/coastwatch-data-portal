// Samples each palette's real colours from the THREDDS ncWMS server (GetLegendGraphic with
// COLORBARONLY=true) for public/config/palettes.json (the UI draws colour bars from them; `swatch`
// stays the approximate picker preview). `stops` are the portal's original colours: set once, never
// overwritten. A server that now draws a visibly different version goes under `hostStops.<host>`.
// Servers with only ncWMS's stock palettes (`STOCK_HOSTS`) draw most of ours differently: all their colours are
// sampled from one of them.
// Usage: LIVE=1 node scripts/gen-palette-stops.mjs [stock]   (needs network; the result is committed)
// "stock" samples only the stock servers.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

if (process.env.LIVE !== "1") {
  console.error("Set LIVE=1 to fetch palettes from coastwatch.noaa.gov.");
  process.exit(1);
}
const FILE = new URL("../public/config/palettes.json", import.meta.url);
const BASE =
  "https://coastwatch.noaa.gov/thredds/wms/staticNetCDF_Test_Cases/colorbar_files/Blended_sst.nc" +
  "?REQUEST=GetLegendGraphic&LAYER=sst_analysis&COLORBARONLY=true&WIDTH=16&HEIGHT=256&NUMCOLORBANDS=250&COLORSCALERANGE=0,1";
const STOCK_HOSTS = ["thredds.ucar.edu", "opendap.co-ops.nos.noaa.gov"];
const STOCK_BASE =
  "https://thredds.ucar.edu/thredds/wms/grib/NCEP/GFS/Global_0p5deg/Best" +
  "?REQUEST=GetLegendGraphic&LAYER=Temperature_surface&COLORBARONLY=true&WIDTH=16&HEIGHT=256&NUMCOLORBANDS=250&COLORSCALERANGE=0,1";
const STOPS = 16;
/** Channel difference (0-255) from which two versions of a palette look different in the colour bar. */
const VISIBLE = 24;
const GENERIC_HOST = new URL(BASE).host;
const APP = JSON.parse(readFileSync(new URL("../public/config/app.json", import.meta.url), "utf8"));

/** Point a colour-bar URL at our palette `id`, spelled the way the URL's host wants it. */
function setStyle(u, id) {
  const dialect = APP.hosts[u.host]?.wmsStyles;
  const name = dialect?.palettes?.[id] ?? id;
  u.searchParams.set("PALETTE", name);
  u.searchParams.set("STYLES", `${dialect?.prefixes?.boxfill ?? "boxfill"}/${name}`);
  return u.toString();
}

// A palette name can mean different colours on different ncWMS servers (AOML's `seascapes` is not
// coastwatch's), so sample each palette from a layer that really uses it: one on the generic
// server when there is one, otherwise the first layer that has a legend URL. Palettes no layer
// uses keep the generic sample.
const LAYERS_DIR = new URL("../public/config/layers/", import.meta.url);
const sampleLayers = new Map();
for (const f of readdirSync(LAYERS_DIR).filter((n) => n.endsWith(".json"))) {
  for (const l of JSON.parse(readFileSync(new URL(f, LAYERS_DIR), "utf8")).layers ?? []) {
    const id = l.style?.palette;
    if (!id || !l.legend?.url) continue;
    const prev = sampleLayers.get(id);
    const onGeneric = new URL(l.legend.url).host === GENERIC_HOST;
    if (!prev || (!prev.onGeneric && onGeneric)) sampleLayers.set(id, { layer: l, onGeneric });
  }
}

function colourBarUrl(id) {
  const found = sampleLayers.get(id);
  if (!found) return setStyle(new URL(BASE), id);
  const u = new URL(found.layer.legend.url);
  const { min, max } = found.layer.style;
  u.searchParams.set("COLORBARONLY", "true");
  u.searchParams.set("WIDTH", "16");
  u.searchParams.set("HEIGHT", "256");
  u.searchParams.set("NUMCOLORBANDS", "250");
  u.searchParams.set("COLORSCALERANGE", `${min},${max}`);
  return setStyle(u, id);
}

/** Minimal 8-bit RGBA/RGB PNG decoder (non-interlaced), enough for ncWMS colour bars. */
function decodePng(buf) {
  let p = 8;
  let w = 0,
    h = 0,
    ct = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString("latin1", p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      ct = data[9];
      if (data[8] !== 8 || data[12] !== 0) throw new Error("unsupported PNG");
    } else if (type === "IDAT") idat.push(data);
    p += 12 + len;
  }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0;
  if (!bpp) throw new Error(`unsupported PNG colour type ${ct}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? out[y * stride + x - bpp] : 0;
      const b = y ? out[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y ? out[(y - 1) * stride + x - bpp] : 0;
      let r = v;
      if (f === 1) r = v + a;
      else if (f === 2) r = v + b;
      else if (f === 3) r = v + ((a + b) >> 1);
      else if (f === 4) {
        const pp = a + b - c,
          pa = Math.abs(pp - a),
          pb = Math.abs(pp - b),
          pc = Math.abs(pp - c);
        r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      out[y * stride + x] = r & 255;
    }
  }
  return { w, h, bpp, px: out };
}

/** Largest difference in any colour channel between two samplings of a palette. */
function difference(a, b) {
  const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  return Math.max(...a.flatMap((c, i) => rgb(c).map((v, k) => Math.abs(v - rgb(b[i])[k]))));
}

const hex = (n) => n.toString(16).padStart(2, "0");
const doc = JSON.parse(readFileSync(FILE, "utf8"));

/** The colours of a colour-bar image, low to high; null when the server has none. */
async function sample(id, url) {
  const res = await fetch(url);
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("png")) {
    console.warn(`${id}: HTTP ${res.status}, left without stops`);
    return null;
  }
  const { w, h, bpp, px } = decodePng(Buffer.from(await res.arrayBuffer()));
  const stops = [];
  for (let i = 0; i < STOPS; i++) {
    // Top of the vertical bar is the maximum: read bottom-up so stops run low to high.
    const y = Math.min(h - 1, Math.round(((STOPS - 1 - i) / (STOPS - 1)) * (h - 1)));
    const o = (y * w + (w >> 1)) * bpp;
    stops.push(`#${hex(px[o])}${hex(px[o + 1])}${hex(px[o + 2])}`);
  }
  return stops;
}

if (process.argv[2] !== "stock") await sampleOwn();
for (const pal of doc.palettes) {
  const stops = await sample(pal.id, setStyle(new URL(STOCK_BASE), pal.id));
  if (!stops) continue;
  const differs = difference(pal.stops, stops) > VISIBLE;
  const hostStops = { ...pal.hostStops };
  for (const host of STOCK_HOSTS) {
    if (differs) hostStops[host] = stops;
    else delete hostStops[host];
  }
  if (Object.keys(hostStops).length > 0) pal.hostStops = hostStops;
  else delete pal.hostStops;
  console.log("stock", pal.id, stops[0], stops[STOPS >> 1], stops[STOPS - 1]);
}

async function sampleOwn() {
  for (const pal of doc.palettes) {
    const url = colourBarUrl(pal.id);
    const stops = await sample(pal.id, url);
    if (!stops) continue;
    const { host } = new URL(url);
    const { [host]: _old, ...others } = pal.hostStops ?? {};
    delete pal.hostStops;
    if (!pal.stops) pal.stops = stops;
    else if (difference(pal.stops, stops) > VISIBLE) others[host] = stops;
    if (Object.keys(others).length > 0) pal.hostStops = others;
    console.log(pal.id, stops[0], stops[STOPS >> 1], stops[STOPS - 1]);
  }
}
const lines = doc.palettes.map(
  (p) =>
    "    " +
    JSON.stringify(p).replace(/^\{/, "{ ").replace(/\}$/, " }").replace(/":/g, '": ').replace(/,"/g, ', "'),
);
const { palettes: _omit, ...head } = doc;
const headText = Object.entries(head)
  .map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
  .join("\n");
writeFileSync(FILE, `{\n${headText}\n  "palettes": [\n${lines.join(",\n")}\n  ]\n}\n`);
