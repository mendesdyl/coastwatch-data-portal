// Pure parsers for the server responses the snapshot scripts read. No network, no config: each takes a
// string and returns plain data, so fixtures in ../fixtures cover them.

const decode = (s) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");

/**
 * THREDDS catalog.xml → the files (leaf datasets that have a urlPath) in one directory.
 * @returns {{ name: string, urlPath: string, modified?: string }[]}
 */
export function parseCatalogXml(xml) {
  const out = [];
  // Only leaf datasets carry a urlPath; folders (which wrap their children) are skipped by the pattern.
  const re = /<dataset\b([^>]*\burlPath="[^"]*"[^>]*?)\/?>([\s\S]*?)(?=<dataset\b|<\/dataset>|$)/g;
  for (const m of xml.matchAll(re)) {
    const urlPath = /\burlPath="([^"]*)"/.exec(m[1])?.[1];
    const name = /\bname="([^"]*)"/.exec(m[1])?.[1];
    if (!urlPath || !name) continue;
    const modified = /<date type="modified">([^<]*)<\/date>/.exec(m[2])?.[1];
    out.push({ name: decode(name), urlPath: decode(urlPath), ...(modified ? { modified } : {}) });
  }
  return out;
}

/** YYYY-MM-DD from an ISO timestamp, or null. */
export function isoDay(s) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s.trim());
  return m ? m[1] : null;
}

/**
 * WMS GetCapabilities → the time dimension of the first layer that has one.
 * Handles comma lists and `start/end/period` ranges. Returns the first and last value as ISO strings.
 * @returns {{ first: string, last: string, default?: string, count: number } | null}
 */
export function parseWmsTimeDimension(xml) {
  const m = /<(?:Dimension|Extent)\b([^>]*\bname="time"[^>]*)>([\s\S]*?)<\/(?:Dimension|Extent)>/i.exec(xml);
  if (!m) return null;
  const def = /\bdefault="([^"]*)"/.exec(m[1])?.[1];
  const items = m[2]
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (items.length === 0) return null;
  const bounds = (item) => {
    const [a, b] = item.split("/");
    return [a, b ?? a];
  };
  const first = bounds(items[0])[0];
  const last = bounds(items[items.length - 1])[1];
  return { first, last, ...(def ? { default: def } : {}), count: items.length };
}

/** Day of year → YYYY-MM-DD (UTC). */
function dateFromDoy(year, doy) {
  return new Date(Date.UTC(year, 0, doy)).toISOString().slice(0, 10);
}

/**
 * Sector file names → dates. The portal's sector files carry the data date as `_B<YYYY><JJJ>_` (VIIRS) or
 * `_I<YYYY><JJJ>_` (OLCI); the first such token wins.
 * @param {{ name: string }[]} files
 * @returns {{ file: string, date: string }[]} sorted by date
 */
export function parseSectorFiles(files) {
  const out = [];
  for (const f of files) {
    const m = /_[A-Z](\d{4})(\d{3})(?!\d)/.exec(f.name);
    if (!m) continue;
    const doy = Number(m[2]);
    if (doy < 1 || doy > 366) continue;
    out.push({ file: f.name, date: dateFromDoy(Number(m[1]), doy) });
  }
  return out.sort((a, b) =>
    a.date === b.date ? a.file.localeCompare(b.file) : a.date.localeCompare(b.date),
  );
}

const VIIRS_X = ["U", "V", "W", "X", "Y", "Z"];
const VIIRS_Y = ["W", "X", "Y", "Z"];
const OLCI_X = "ABCDEFGHIJKLMNOPQR".split("");
const OLCI_Y = "ABCDEFGHIJKL".split("");

/**
 * All sector codes of a grid with their extents [w, s, e, n], mirroring tile2Vsector / tile2Osector in the
 * portal's sectorLookup.js: VIIRS is 6 x 4 tiles (60 x 45 degrees), OLCI 18 x 12 tiles (20 x 15 degrees).
 * The portal appends "00" to the two-letter tile code to name the THREDDS directory.
 * @param {"viirs" | "olci"} grid
 * @returns {Record<string, [number, number, number, number]>}
 */
export function sectorGrid(grid) {
  const xs = grid === "olci" ? OLCI_X : VIIRS_X;
  const ys = grid === "olci" ? OLCI_Y : VIIRS_Y;
  const dx = 360 / xs.length;
  const dy = 180 / ys.length;
  const out = {};
  xs.forEach((cx, i) =>
    ys.forEach((cy, j) => {
      out[`${cx}${cy}00`] = [-180 + i * dx, -90 + j * dy, -180 + (i + 1) * dx, -90 + (j + 1) * dy];
    }),
  );
  return out;
}

/** The portal picks the grid from the legacy id's suffix: ...Of is OLCI 300 m, anything else VIIRS-style. */
export function sectorGridFor(layer) {
  return /Of$/.test(layer.legacyId ?? "") ? "olci" : "viirs";
}

/** Minimal CSV: header row, quoted fields, CRLF. Returns one object per row keyed by header. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x !== "")) rows.push(row);
  const [head, ...body] = rows;
  if (!head) return [];
  const keys = head.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

const num = (s) => {
  const n = Number(s);
  return s !== "" && Number.isFinite(n) ? n : null;
};

/** EPA estuary locations CSV (EstuaryID,State,Estuary,longitude,latitude). Rows without a position are dropped. */
export function parseEpaEstuaries(text) {
  return parseCsv(text)
    .map((r) => ({
      id: r.EstuaryID,
      state: r.State,
      name: r.Estuary,
      lon: num(r.longitude),
      lat: num(r.latitude),
    }))
    .filter((r) => r.id && r.lon !== null && r.lat !== null);
}

/**
 * Cape Cod ponds (SDD) CSV (id,town,pond,x,y,sdd_<year>). The year comes from the last header, so a new
 * year's file needs no code change.
 * @returns {{ year: number | null, ponds: { id: string, town: string, name: string, lon: number, lat: number, sdd: number | null }[] }}
 */
export function parseSddPonds(text) {
  const rows = parseCsv(text);
  const col = rows.length ? Object.keys(rows[0]).find((k) => /^sdd_\d{4}$/.test(k)) : undefined;
  const ponds = rows
    .map((r) => ({
      id: r.id,
      town: r.town,
      name: r.pond,
      lon: num(r.x),
      lat: num(r.y),
      sdd: col ? num(r[col]) : null,
    }))
    .filter((r) => r.id && r.lon !== null && r.lat !== null);
  return { year: col ? Number(col.slice(4)) : null, ponds };
}

/**
 * NHC CurrentStorms.json → active storms. The three KMZ URLs follow the portal's patterns (RESEARCH §2.6),
 * built from the storm id (e.g. "al092024"), not read from the response.
 */
export function parseNhcStorms(json) {
  const list = Array.isArray(json?.activeStorms) ? json.activeStorms : [];
  const out = [];
  for (const s of list) {
    const id = typeof s?.id === "string" ? s.id.toLowerCase() : "";
    if (!/^(al|ep|cp)\d{6}$/.test(id)) continue;
    const up = id.toUpperCase();
    out.push({
      id,
      name: String(s.name ?? ""),
      classification: String(s.classification ?? ""),
      intensityKt: num(String(s.intensity ?? "")),
      pressureMb: num(String(s.pressure ?? "")),
      lat: num(String(s.latitudeNumeric ?? "")),
      lon: num(String(s.longitudeNumeric ?? "")),
      lastUpdate: String(s.lastUpdate ?? ""),
      kmz: {
        cone: `https://www.nhc.noaa.gov/storm_graphics/api/${up}_CONE_latest.kmz`,
        track: `https://www.nhc.noaa.gov/storm_graphics/api/${up}_TRACK_latest.kmz`,
        best: `https://www.nhc.noaa.gov/gis/best_track/${id}_best_track.kmz`,
      },
    });
  }
  return out;
}

/** True when the bytes start like a ZIP (KMZ) file. */
export function looksLikeZip(buf) {
  return buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
}

/** Directory listing HTML with `YYYYMMDD/` links → ISO dates, ascending. */
export function parseDateListing(html) {
  const days = new Set();
  for (const m of html.matchAll(/href="(\d{4})(\d{2})(\d{2})\/?"/g)) {
    const iso = `${m[1]}-${m[2]}-${m[3]}`;
    if (!Number.isNaN(Date.parse(iso)) && new Date(iso).toISOString().startsWith(iso)) days.add(iso);
  }
  return [...days].sort();
}

const unCdata = (s) => s.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").trim();

function coords(block) {
  const raw = /<coordinates>([\s\S]*?)<\/coordinates>/.exec(block)?.[1] ?? "";
  return raw
    .trim()
    .split(/\s+/)
    .map((t) => t.split(",").slice(0, 2).map(Number))
    .filter((c) => c.length === 2 && c.every(Number.isFinite));
}

function geometriesOf(placemark) {
  const out = [];
  for (const m of placemark.matchAll(/<Point>([\s\S]*?)<\/Point>/g)) {
    const c = coords(m[1])[0];
    if (c) out.push({ type: "Point", coordinates: c });
  }
  for (const m of placemark.matchAll(/<LineString>([\s\S]*?)<\/LineString>/g)) {
    const c = coords(m[1]);
    if (c.length >= 2) out.push({ type: "LineString", coordinates: c });
  }
  for (const m of placemark.matchAll(/<Polygon>([\s\S]*?)<\/Polygon>/g)) {
    const rings = [...m[1].matchAll(/<(?:outer|inner)BoundaryIs>([\s\S]*?)<\/(?:outer|inner)BoundaryIs>/g)]
      .map((r) => coords(r[1]))
      .filter((r) => r.length >= 4);
    if (rings.length) out.push({ type: "Polygon", coordinates: rings });
  }
  return out;
}

/**
 * KML → GeoJSON features (Point, LineString, Polygon; several geometries in one Placemark become a
 * GeometryCollection). Styles are dropped; `name` and `extra` go into `properties`.
 */
export function kmlToFeatures(kml, extra = {}) {
  const features = [];
  for (const m of kml.matchAll(/<Placemark\b[\s\S]*?<\/Placemark>/g)) {
    const geoms = geometriesOf(m[0]);
    if (!geoms.length) continue;
    const name = /<name>([\s\S]*?)<\/name>/.exec(m[0])?.[1];
    features.push({
      type: "Feature",
      properties: { ...(name ? { name: decode(unCdata(name)) } : {}), ...extra },
      geometry: geoms.length === 1 ? geoms[0] : { type: "GeometryCollection", geometries: geoms },
    });
  }
  return features;
}
