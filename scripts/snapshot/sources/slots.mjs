// Sub-daily slot index (slots.json): for every layer with a sub-daily step, which grid slots have a file on
// each of the last `slotDays` days. Reuses the directory listings of the latest source (shared `ctx.listing`
// cache, so a folder is never listed twice in a run). A failing layer keeps its previous entry.
import { catalogUrl, isAggregation } from "../lib/latest.mjs";
import { parseSlotListing, parseWmsTimeDimension } from "../lib/parsers.mjs";
import {
  dayDir,
  encodeSlots,
  groupSlots,
  parseWmsTimeValues,
  slotsFromFiles,
  windowDates,
} from "../lib/slots.mjs";
import { dirLister, pool } from "./gridded.mjs";

/** Layers walk in parallel, but each layer's days are listed one after the other. */
const LAYER_WORKERS = 3;
const isSubDaily = (l) => /^PT/.test(l.source?.time?.step ?? "");

export const slotsSource = {
  name: "slots",
  async run(ctx) {
    const days = windowDates(ctx.today, ctx.slotDays);
    const listing = ctx.listing ?? dirLister(ctx.http);
    const layers = [
      ...ctx.layers.filter(isSubDaily),
      ...ctx.imageryLayers.filter((l) => isSubDaily(l) && l.source.latest?.format),
    ];
    await ctx.attempt("slots.json", async () => {
      const prev = (await ctx.store.readJson("slots.json"))?.layers ?? {};
      const newest = (await ctx.store.readJson("latest.json"))?.layers ?? {};
      const out = {};
      for (const l of layers) if (prev[l.id]) out[l.id] = prev[l.id]; // kept when a layer fails
      let refreshed = 0;
      let failed = 0;
      let slots = 0;
      await pool(
        layers,
        LAYER_WORKERS,
        async (layer) => {
          try {
            const step = layer.source.time.step;
            const byDay = await slotsOfLayer(ctx, listing, layer, days, newest[layer.id]?.latest);
            const encoded = Object.fromEntries(days.map((d) => [d, encodeSlots(byDay[d] ?? [])]));
            slots += days.reduce((n, d) => n + (byDay[d]?.length ?? 0), 0);
            out[layer.id] = { step, days: encoded };
            refreshed++;
          } catch (e) {
            failed++;
            ctx.log(`  ${layer.id}: ${e.message}${out[layer.id] ? " (kept previous)" : ""}`);
          }
        },
        ctx.expired,
      );
      if (refreshed === 0 && layers.length > 0) throw new Error(`no layer listed (${failed} errors)`);
      const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
      return {
        body: { days: ctx.slotDays, layers: sorted },
        note: `${refreshed}/${layers.length} layers, ${days.length} days, ${slots} slots${failed ? `, ${failed} errors` : ""}${ctx.expired() ? ", time budget reached" : ""}`,
      };
    });
  },
};

/** date → ["HH:MM", ...] for one layer, by whatever listing its source offers. Throws when it can't be read. */
async function slotsOfLayer(ctx, listing, layer, days, latestDate) {
  const src = layer.source;
  // Slot-named folders (GOES true colour): one listing holds every day.
  if (src.type !== "thredds-wms") {
    const html = await ctx.http.text(src.latest.listing);
    if (!html) throw new Error("slot listing unavailable");
    return groupSlots(parseSlotListing(html, src.latest.format), days);
  }
  // A product (ended or just idle) whose newest file predates the window has nothing to list. latest.json is
  // refreshed by the latest source earlier in the same run.
  if (latestDate && latestDate < days[0]) return groupSlots([], days);
  // Aggregations answer with the whole time dimension at once.
  if (isAggregation(layer, ctx.today)) {
    const xml = await ctx.http.text(
      `${src.base}${src.time.fileBase ?? ""}?service=WMS&version=1.3.0&request=GetCapabilities`,
    );
    const values = xml && parseWmsTimeDimension(xml) && parseWmsTimeValues(xml);
    if (!values) throw new Error("no WMS time dimension");
    return groupSlots(values, days);
  }
  // File per slot: list each day folder (a missing folder is an empty day).
  const out = {};
  let found = 0;
  for (const date of days) {
    const rel = dayDir(layer, date);
    const url = rel === null ? null : catalogUrl(src.base, rel);
    if (!url) throw new Error("no catalog route");
    const dir = await listing(url);
    if (dir) found++;
    out[date] = slotsFromFiles(layer, date, dir?.files ?? null);
  }
  // Every folder missing on an active layer is more likely an outage than a day without data.
  if (found === 0 && layer.status !== "ended") throw new Error("no day folder could be listed");
  return out;
}
