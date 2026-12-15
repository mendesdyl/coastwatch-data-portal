// Gridded products: latest date per layer (latest.json) and high-res sector file lists (sectors/<id>.json).
import { findLatest, isAggregation, catalogUrl } from "../lib/latest.mjs";
import {
  isoDay,
  isoSlot,
  parseSlotListing,
  parseCatalogXml,
  parseDateListing,
  parseSectorFiles,
  parseWmsTimeDimension,
  sectorGrid,
  sectorGridFor,
} from "../lib/parsers.mjs";

const POOL = 6;
const isSubDailyStep = (step) => /^PT/.test(step);

/** Runs `fn(item)` for every item with `n` workers; stops taking new items when `stop()` is true. */
async function pool(items, n, fn, stop = () => false) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length && !stop()) await fn(items[next++]);
    }),
  );
}

/** Directory listings shared by every layer that reads the same THREDDS folder. */
function dirLister(http) {
  const cache = new Map();
  return (url) => {
    if (!cache.has(url)) {
      cache.set(
        url,
        http.text(url).then((xml) => (xml ? new Set(parseCatalogXml(xml).map((d) => d.name)) : null)),
      );
    }
    return cache.get(url);
  };
}

export const latestSource = {
  name: "latest",
  async run(ctx) {
    const layers = ctx.layers.filter((l) => l.source.time.code !== "f");
    await ctx.attempt("latest.json", async () => {
      const prev = (await ctx.store.readJson("latest.json"))?.layers ?? {};
      const out = { ...prev };
      const listDir = dirLister(ctx.http);
      let done = 0;
      let failed = 0;
      let skipped = 0;
      const todo = layers.filter((l) => !(l.status === "ended" && prev[l.id]));
      await pool(
        todo,
        POOL,
        async (layer) => {
          try {
            let found;
            if (isAggregation(layer, ctx.today)) {
              const xml = await ctx.http.text(
                `${layer.source.base}${layer.source.time.fileBase ?? ""}?service=WMS&version=1.3.0&request=GetCapabilities`,
              );
              const dim = xml && parseWmsTimeDimension(xml);
              const slot = dim && isoSlot(dim.last);
              // Sub-daily aggregations also report the time of the newest step.
              found = slot
                ? {
                    latest: slot.date,
                    ...(isSubDailyStep(layer.source.time.step) ? { latestTime: slot.time } : {}),
                  }
                : dim && isoDay(dim.last)
                  ? { latest: isoDay(dim.last) }
                  : null;
            } else {
              found = await findLatest(layer, ctx.today, listDir);
            }
            if (found === "unsupported") {
              skipped++;
              ctx.log(`  ${layer.id}: no catalog route, skipped`);
            } else if (found) {
              out[layer.id] = found;
              done++;
            } else
              ctx.log(
                `  ${layer.id}: nothing in the look-back window${prev[layer.id] ? " (kept previous)" : ""}`,
              );
          } catch (e) {
            failed++;
            ctx.log(`  ${layer.id}: ${e.message}`);
          }
        },
        ctx.expired,
      );
      // OCView imagery: the newest YYYYMMDD/ entry of the listing (this year, else last year's).
      const year = Number(ctx.today.slice(0, 4));
      await pool(
        ctx.imageryLayers.filter((l) => !(l.status === "ended" && prev[l.id])),
        POOL,
        async (layer) => {
          try {
            const fmt = layer.source.latest.format;
            if (fmt) {
              // Slot listing (GOES): the newest entry that is not in the future gives date and time.
              const html = await ctx.http.text(layer.source.latest.listing);
              const nowSlot = new Date().toISOString().slice(0, 16);
              const slot = html
                ? parseSlotListing(html, fmt)
                    .filter((x) => `${x.date}T${x.time}` <= nowSlot)
                    .at(-1)
                : null;
              if (slot) {
                out[layer.id] = { latest: slot.date, latestTime: slot.time };
                done++;
              } else ctx.log(`  ${layer.id}: no slots in listing`);
              return;
            }
            for (const y of [year, year - 1]) {
              const html = await ctx.http.text(layer.source.latest.listing.replace("{YYYY}", String(y)));
              const days = html ? parseDateListing(html).filter((d) => d <= ctx.today) : [];
              if (days.length) {
                out[layer.id] = { latest: days[days.length - 1] };
                done++;
                return;
              }
            }
            ctx.log(`  ${layer.id}: no dates in listing`);
          } catch (e) {
            failed++;
            ctx.log(`  ${layer.id}: ${e.message}`);
          }
        },
        ctx.expired,
      );
      if (done === 0 && todo.length > 0)
        throw new Error(`no layer resolved (${failed} errors, ${skipped} unsupported)`);
      const note = `${done}/${todo.length + ctx.imageryLayers.length} layers refreshed${failed ? `, ${failed} errors` : ""}${ctx.expired() ? ", time budget reached" : ""}`;
      return { body: { layers: out }, note };
    });
  },
};

export const sectorsSource = {
  name: "sectors",
  async run(ctx) {
    const layers = ctx.layers.filter((l) => l.source.time.code === "f");
    for (const layer of layers) {
      await ctx.attempt(`sectors/${layer.id}.json`, async () => {
        const grid = sectorGrid(sectorGridFor(layer));
        const codes = Object.keys(grid);
        const entries = [];
        let errors = 0;
        let found = 0;
        await pool(
          codes,
          POOL,
          async (sector) => {
            const url = catalogUrl(layer.source.base.replace(/\/?$/, sector + "/"), "");
            try {
              const xml = await ctx.http.text(url);
              if (!xml) return;
              const files = parseSectorFiles(parseCatalogXml(xml));
              if (files.length) found++;
              for (const f of files) {
                entries.push({
                  date: f.date,
                  sector,
                  path: `${sector}/${f.file}`,
                  extent: grid[sector].map(Number),
                });
              }
            } catch (e) {
              errors++;
              ctx.log(`  ${layer.id} ${sector}: ${e.message}`);
            }
          },
          ctx.expired,
        );
        if (found === 0 || errors > codes.length / 2) {
          throw new Error(`${found} of ${codes.length} sectors listed, ${errors} errors`);
        }
        // Keep the newest `sectorDays` dates; each sector's catalog is a rolling window of about two months.
        const dates = [...new Set(entries.map((e) => e.date))].sort().slice(-ctx.sectorDays);
        const byDate = {};
        for (const d of dates) {
          byDate[d] = entries
            .filter((e) => e.date === d)
            .sort((a, b) => a.sector.localeCompare(b.sector) || a.path.localeCompare(b.path))
            .map(({ sector, path, extent }) => ({ sector, path, extent }));
        }
        return {
          compact: true,
          body: { dates: byDate },
          note: `${found}/${codes.length} sectors, ${dates.length} dates`,
        };
      });
    }
  },
};
