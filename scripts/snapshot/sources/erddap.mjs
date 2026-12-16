// ERDDAP coverage (erddap.json): each dataset's newest time on ERDDAP, for the datasets the layer configs link
// to. NOAA's ERDDAP copy of a product can lag the THREDDS files the map draws, and a point link for a date
// ERDDAP doesn't have yet is a 404; the popup and the time-series tool read this to link the newest date instead.
// One `allDatasets` request per server (about 60 KB) covers every dataset on it.
import { allDatasetsUrl, erddapDatasetsByHost, mergeErddap, parseAllDatasets } from "../lib/erddap.mjs";

export const erddapSource = {
  name: "erddap",
  async run(ctx) {
    await ctx.attempt("erddap.json", async () => {
      const byHost = erddapDatasetsByHost(ctx.configLayers, ctx.erddapBase);
      if (byHost.size === 0) throw new Error("no ERDDAP datasets in the layer configs");
      const prev = (await ctx.store.readJson("erddap.json"))?.datasets ?? {};
      const fresh = new Map();
      const failures = [];
      for (const root of byHost.keys()) {
        const host = new URL(root).host;
        try {
          // A busy ERDDAP (reloading its datasets) took over two minutes to answer on 2026-12-15.
          const text = await ctx.http.text(allDatasetsUrl(root), { timeout: 180_000 });
          if (text === null) throw new Error("HTTP error");
          fresh.set(root, parseAllDatasets(text));
        } catch (e) {
          fresh.set(root, null);
          failures.push(`${host}: ${e instanceof Error ? e.message : e}`);
        }
      }
      if (failures.length === byHost.size) throw new Error(failures.join("; "));
      const { datasets, updated, kept, missing } = mergeErddap(byHost, fresh, prev);
      const note = [
        `${updated} datasets from ${byHost.size - failures.length}/${byHost.size} servers`,
        kept ? `${kept} kept from the last run` : "",
        missing ? `${missing} unknown` : "",
        failures.length ? `failed: ${failures.join("; ")}` : "",
      ]
        .filter(Boolean)
        .join(", ");
      return { body: { datasets }, note };
    });
  },
};
