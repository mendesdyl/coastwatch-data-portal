// Point datasets: EPA estuaries, Cape Cod ponds (SDD).
import { parseEpaEstuaries, parseEpaSeries, parseSddPonds, parseSddSeries } from "../lib/parsers.mjs";

async function must(ctx, url) {
  const text = await ctx.http.text(url);
  if (text === null) throw new Error(`HTTP error from ${new URL(url).host}`);
  return text;
}

export const epaSource = {
  name: "epa",
  async run(ctx) {
    await ctx.attempt("epa-estuaries.json", async () => {
      const estuaries = parseEpaEstuaries(
        await must(ctx, "https://www.star.nesdis.noaa.gov/data/pub0015/coastwatch/epa/epa_locations.csv"),
      );
      if (estuaries.length === 0) throw new Error("no rows parsed");
      return { body: { estuaries }, note: `${estuaries.length} estuaries` };
    });
  },
};

export const sddSource = {
  name: "sdd",
  async run(ctx) {
    await ctx.attempt("sdd-ponds.json", async () => {
      const { year, ponds } = parseSddPonds(
        await must(ctx, "https://www.star.nesdis.noaa.gov/data/pub0015/coastwatch/sdd/sdd_locations.csv"),
      );
      if (ponds.length === 0) throw new Error("no rows parsed");
      return { body: { year, ponds }, note: `${ponds.length} ponds` };
    });
  },
};

// Per-id graph series. The origin (coastwatch.noaa.gov/cw_html) sends no CORS headers and the files are
// 2 MB and 5 MB of long-format CSV, so they are condensed into one compact file each.
const SERIES = [
  {
    file: "epa-series.json",
    url: "https://coastwatch.noaa.gov/cw_html/EPA_estuary_SST_all.csv",
    parse: parseEpaSeries,
    columns: { annual: ["year", "sst", "sd"], monthly: ["year", "month", "sst", "sd"] },
    unit: "degC",
  },
  {
    file: "sdd-series.json",
    url: "https://coastwatch.noaa.gov/cw_html/ssd/NOAA_ponds3.csv",
    parse: parseSddSeries,
    columns: { annual: ["year", "sdd"], monthly: ["year", "month", "sdd"] },
    unit: "m",
  },
];

export const seriesSource = {
  name: "series",
  async run(ctx) {
    for (const s of SERIES) {
      await ctx.attempt(s.file, async () => {
        const series = s.parse(await must(ctx, s.url));
        const n = Object.keys(series).length;
        if (n === 0) throw new Error("no rows parsed");
        return {
          body: { origin: s.url, unit: s.unit, columns: s.columns, series },
          compact: true,
          note: `${n} series`,
        };
      });
    }
  },
};
