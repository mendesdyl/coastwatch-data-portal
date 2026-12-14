// Point datasets: EPA estuaries, Cape Cod ponds (SDD).
import { parseEpaEstuaries, parseSddPonds } from "../lib/parsers.mjs";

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
