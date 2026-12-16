// Gridded products: latest date per layer (latest.json) and high-res sector file lists (sectors/<id>.json).
import { findEarliest, findLatest, findLatestUnbounded, isAggregation, catalogUrl } from "../lib/latest.mjs";
import {
  isoDay,
  isoSlot,
  parseSlotListing,
  parseCatalogFolders,
  parseCatalogXml,
  parseDateListing,
  parseSectorFiles,
  parseYearListing,
  parseWmsTimeDimension,
  sectorGrid,
  sectorGridFor,
} from "../lib/parsers.mjs";

const POOL = 6;
const isSubDailyStep = (step) => /^PT/.test(step);

/** Runs `fn(item)` for every item with `n` workers; stops taking new items when `stop()` is true. */
export async function pool(items, n, fn, stop = () => false) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length && !stop()) await fn(items[next++]);
    }),
  );
}

/** Directory listings shared by every layer that reads the same THREDDS folder: `{ files, folders }`, null if missing. */
export function dirLister(http) {
  const cache = new Map();
  return (url) => {
    if (!cache.has(url)) {
      cache.set(
        url,
        http.text(url).then((xml) =>
          xml
            ? {
                // NCEI titles files ("GFS Grid 3 ... .grb2"), so the file name is the end of urlPath as well.
                files: new Set(parseCatalogXml(xml).flatMap((d) => [d.name, d.urlPath.split("/").at(-1)])),
                folders: new Set(parseCatalogFolders(xml)),
              }
            : null,
        ),
      );
    }
    return cache.get(url);
  };
}

/** OCView imagery: the oldest dated folder, read from the year folders of the parent listing. */
async function oldestImageryDay(http, listing, today) {
  const parent = listing.replace(/\{YYYY\}\/?$/, "");
  const html = await http.text(parent);
  for (const y of html ? parseYearListing(html) : []) {
    const page = await http.text(listing.replace("{YYYY}", String(y)));
    const days = page ? parseDateListing(page).filter((d) => d <= today) : [];
    if (days.length) return days[0];
  }
  return null;
}

export const latestSource = {
  name: "latest",
  async run(ctx) {
    const layers = ctx.layers.filter((l) => l.source.time.code !== "f");
    await ctx.attempt("latest.json", async () => {
      const prev = (await ctx.store.readJson("latest.json"))?.layers ?? {};
      const out = { ...prev };
      const listing = ctx.listing ?? dirLister(ctx.http);
      const listDir = (url) => listing(url).then((l) => l?.files ?? null);
      let done = 0;
      let failed = 0;
      let skipped = 0;
      let starts = 0;
      let startMisses = 0;
      // Ended layers are looked up once; one that has an entry but no `start` yet is only backfilled.
      const todo = layers.filter((l) => !(l.status === "ended" && prev[l.id]?.start));
      await pool(
        todo,
        POOL,
        async (layer) => {
          try {
            const kept = prev[layer.id];
            const backfill = layer.status === "ended" && kept;
            let found;
            let start = kept?.start
              ? { start: kept.start, ...(kept.startTime ? { startTime: kept.startTime } : {}) }
              : null;
            const agg = isAggregation(layer, ctx.today);
            if (backfill && !agg) {
              found = { ...kept };
            } else if (agg) {
              const xml = await ctx.http.text(
                `${layer.source.base}${layer.source.time.fileBase ?? ""}?service=WMS&version=1.3.0&request=GetCapabilities`,
              );
              const dim = xml && parseWmsTimeDimension(xml);
              const slot = dim && isoSlot(dim.last);
              const subDaily = isSubDailyStep(layer.source.time.step);
              // Sub-daily aggregations also report the time of the newest step.
              found = slot
                ? { latest: slot.date, ...(subDaily ? { latestTime: slot.time } : {}) }
                : dim && isoDay(dim.last)
                  ? { latest: isoDay(dim.last) }
                  : null;
              // The capabilities already list the first step, so the start is refreshed for free.
              const first = dim && isoSlot(dim.first);
              if (first) start = { start: first.date, ...(subDaily ? { startTime: first.time } : {}) };
            } else {
              found = await findLatest(layer, ctx.today, listDir);
            }
            if (found === "unsupported") {
              skipped++;
              ctx.log(`  ${layer.id}: no catalog route, skipped`);
              return;
            }
            if (!found && !kept && !agg && layer.status === "ended" && !ctx.expired()) {
              // An ended product whose newest file is older than the look-back window: search without a window
              // (bounded by the per-layer catalog cap). Once it has an entry it is skipped like any ended layer.
              const r = await findLatestUnbounded(layer, ctx.today, listing);
              if (r && r !== "unsupported") found = r;
            }
            if (!found) {
              ctx.log(`  ${layer.id}: nothing in the look-back window${kept ? " (kept previous)" : ""}`);
              if (!backfill) return;
              found = { ...kept };
            }
            // File layouts: look the first date up only when it is missing (it rarely changes), within the budget.
            if (!start && !ctx.expired() && !agg) {
              const r = await findEarliest(layer, found.latest, listing);
              if (r && r !== "unsupported") start = r;
              else
                ctx.log(
                  `  ${layer.id}: first date not found${r === "unsupported" ? " (no catalog route)" : ""}`,
                );
            }
            if (start) starts++;
            else {
              startMisses++;
              if (agg) ctx.log(`  ${layer.id}: no first time in the capabilities`);
            }
            const entry = { ...found };
            delete entry.start;
            delete entry.startTime;
            out[layer.id] = { ...entry, ...(start ?? {}) };
            done++;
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
        ctx.imageryLayers.filter(
          (l) => !(l.status === "ended" && prev[l.id] && (l.source.latest.format || prev[l.id].start)),
        ),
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
            const kept = prev[layer.id];
            let latest = layer.status === "ended" && kept ? kept.latest : null;
            for (const y of latest ? [] : [year, year - 1]) {
              const html = await ctx.http.text(layer.source.latest.listing.replace("{YYYY}", String(y)));
              const days = html ? parseDateListing(html).filter((d) => d <= ctx.today) : [];
              if (days.length) {
                latest = days[days.length - 1];
                break;
              }
            }
            if (latest) {
              // The first date rarely changes: look it up only when it is missing.
              const start =
                kept?.start ??
                (ctx.expired()
                  ? null
                  : await oldestImageryDay(ctx.http, layer.source.latest.listing, ctx.today));
              if (start) starts++;
              else startMisses++;
              out[layer.id] = { latest, ...(start ? { start } : {}) };
              done++;
              return;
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
      const note = `${done}/${todo.length + ctx.imageryLayers.length} layers refreshed${starts ? `, ${starts} with a start date${startMisses ? ` (${startMisses} without)` : ""}` : ""}${failed ? `, ${failed} errors` : ""}${ctx.expired() ? ", time budget reached" : ""}`;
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
