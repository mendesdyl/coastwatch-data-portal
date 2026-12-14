// Overlays whose hosts send no CORS headers: NDBC buoys (KML condensed to GeoJSON), GOES fire (KMZ mirrored
// as-is) and NHC active storms (cone, track and best track KMZ merged into one GeoJSON). File names match the
// `snapshot-vector` layers in public/config/layers/reference.json.
import { strFromU8, unzipSync } from "fflate";
import { kmlToFeatures, looksLikeZip, parseNdbcKml, parseNhcStorms } from "../lib/parsers.mjs";

const HOUR = 3_600_000;
/** The NDBC feed is about 1.5 MB of KML; the GeoJSON is much smaller, but a refresh every run would still churn git. */
const NDBC_MIN_AGE_H = 6;
const STALE_DAYS = 30;

async function get(ctx, url) {
  const r = await ctx.http.request(url);
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  return r;
}

export const ndbcSource = {
  name: "ndbc",
  async run(ctx) {
    const file = "ndbc-buoys.geojson";
    await ctx.attempt(file, async () => {
      const prev = ctx.index[file];
      if (
        prev?.ok &&
        Date.now() - Date.parse(prev.generated) < NDBC_MIN_AGE_H * HOUR &&
        (await ctx.store.has(file))
      ) {
        return {
          binary: true,
          written: false,
          note: `unchanged, refreshed at most every ${NDBC_MIN_AGE_H} h`,
        };
      }
      const r = await get(ctx, "https://www.ndbc.noaa.gov/kml/marineobs_as_kml.php?sort=owner");
      if (!/<kml\b/.test(r.body.subarray(0, 600).toString("utf8"))) throw new Error("not a KML file");
      const body = parseNdbcKml(r.body.toString("utf8"));
      if (body.features.length === 0) throw new Error("no stations parsed");
      return {
        compact: true,
        body,
        note: `${body.features.length} stations, ${body.owners.length} owners`,
      };
    });
  },
};

export const fireSource = {
  name: "fire",
  async run(ctx) {
    const file = "goes-fire.kmz";
    await ctx.attempt(file, async () => {
      const r = await get(ctx, "https://www.ospo.noaa.gov/data/spl/kmlfiles/fire/GOESWfire.kmz");
      if (!looksLikeZip(r.body)) throw new Error("not a KMZ (zip) file");
      const { written } = await ctx.store.writeBinary(file, r.body);
      const lm = r.headers.get("last-modified");
      const age = lm ? (Date.now() - Date.parse(lm)) / 864e5 : 0;
      const stale = age > STALE_DAYS ? `; STALE: origin last modified ${lm}` : "";
      return { binary: true, written, note: `${r.body.length} bytes${stale}` };
    });
  },
};

/** Every .kml inside a KMZ, as text. */
export function kmlsInKmz(buf) {
  const files = unzipSync(new Uint8Array(buf));
  return Object.entries(files)
    .filter(([name]) => name.toLowerCase().endsWith(".kml"))
    .map(([, bytes]) => strFromU8(bytes));
}

export const nhcSource = {
  name: "nhc",
  async run(ctx) {
    await ctx.attempt("nhc-storms.geojson", async () => {
      const text = await ctx.http.text("https://www.nhc.noaa.gov/CurrentStorms.json");
      if (text === null) throw new Error("HTTP error from www.nhc.noaa.gov");
      const storms = parseNhcStorms(JSON.parse(text));
      const features = [];
      let fetched = 0;
      for (const s of storms) {
        for (const [kind, url] of Object.entries(s.kmz)) {
          try {
            const { body } = await get(ctx, url);
            for (const kml of kmlsInKmz(body)) {
              features.push(...kmlToFeatures(kml, { storm: s.id, stormName: s.name, kind }));
            }
            fetched++;
          } catch (e) {
            ctx.log(`  ${s.id} ${kind}: ${e.message}`);
          }
        }
      }
      if (storms.length > 0 && fetched === 0) throw new Error("storms listed but no KMZ could be read");
      return {
        compact: true,
        body: { type: "FeatureCollection", features },
        note: `${storms.length} active storms, ${features.length} features`,
      };
    });
  },
};
