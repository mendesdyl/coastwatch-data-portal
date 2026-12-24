// coverage.json: which NOAA sources are gone or failing (`down`), and the first and last day every other
// service has (`sources`). The layer list reads it for the date tags and the "no data anywhere" mark.
//
// A layer's own source is `down` when:
//   removed  the server answers "not found" for the product's folder (and answers for other folders)
//   empty    the folder is there without a single dated file
//   error    the files are listed, but asking for a map gets a firm refusal on its newest and its first day
// Drawing a map is slow work for these servers, so it is only tried for layers that no other service can draw, and
// for ended products, whose own dates would otherwise count; the rest move to a backup in the browser anyway. A slow or overloaded server proves nothing: whatever we could
// not find out leaves the layer unmarked.
import { catalogUrl, findLatestUnbounded, isAggregation } from "../lib/latest.mjs";
import { coverageRequest, lastDayOf } from "../lib/coverage.mjs";
import { sourceKey } from "../../../src/core/sourceKey.ts";
import { createHttp, createLimiter } from "../lib/http.mjs";
import { dirLister, pool } from "./gridded.mjs";

const WORKERS = 24; // createHttp and the map queues hold back per server, so a slow one delays no other
const MAPS_PER_HOST = 3;
/** A refusal comes within a second or two; a map can take a minute. Waiting longer would tell us nothing. */
const MAP_TIMEOUT_MS = 15_000;
const MAP_BUDGET_MS = 120_000; // per run
/** The scheduled job runs this often; each run starts further down the list (see `inTurn`). */
const RUN_EVERY_MS = 3 * 3600_000;
/** Answers of a busy gateway, not of the product. */
const BUSY = new Set([408, 429, 502, 503, 504]);

/** The list from another place each run, so that the layers a slow server left no time for come first soon. */
export function inTurn(list, now) {
  const from = (Math.floor(now / RUN_EVERY_MS) * Math.ceil(list.length / 4)) % (list.length || 1);
  return [...list.slice(from), ...list.slice(0, from)];
}

/** Every data set that publishes its dates, once: key → { source, steps }. */
function datedSources(layers) {
  const out = new Map();
  for (const l of layers)
    for (const s of [l.source, ...(l.fallbacks ?? []).map((f) => f.source)]) {
      // latest.json has the dates of a layer's own THREDDS file.
      const key = s && !(s === l.source && s.type === "thredds-wms") && sourceKey(s);
      if (key && s.time && !out.has(key)) out.set(key, s);
    }
  return out;
}

/** What the folder says: a state, "listed", or null when there is no folder to look into or no clear answer. */
async function checkFolder(layer, entry, ctx, listing) {
  // One file for all dates has no folder of dated files.
  const folder = isAggregation(layer, ctx.today) ? null : catalogUrl(layer.source.base, "");
  if (!folder) return null;
  if (await listing(folder)) {
    if (entry) return "listed";
    return (await findLatestUnbounded(layer, ctx.today, listing)) === null ? { state: "empty" } : "listed";
  }
  const { status } = await ctx.http.request(folder);
  if (status !== 404 && status !== 410) return null;
  // "Not found" means removed only on a server that still answers for the rest.
  const top = folder.replace(/(\/catalog\/).*/, "$1catalog.xml");
  return (await listing(top)) ? { state: "removed", detail: `HTTP ${status}` } : null;
}

/** Null when a map came back or nothing can be concluded; the refusal when every day asked for is refused. */
async function checkMap(layer, entry, ctx) {
  const days = [[entry.latest, entry.latestTime ?? null]];
  if (entry.start && entry.start !== entry.latest) days.push([entry.start, entry.startTime ?? null]);
  let status = 0;
  for (const [date, time] of days) {
    const url = ctx.mapUrl(layer, date, time);
    if (!url) return null;
    status = await ctx.mapHttp.request(url).then(
      (r) => (r.ok && /^image\//.test(r.headers.get("content-type") ?? "") ? 0 : r.status),
      // createHttp throws a server error as "HTTP 500".
      (e) => Number(/^HTTP (\d{3})$/.exec(e.message)?.[1] ?? 0),
    );
    if (!status || BUSY.has(status)) return null;
  }
  return { state: "error", detail: `HTTP ${status}` };
}

/** Why the layer's own source has nothing to show, or null when it works or we can't tell. */
export async function checkOwn(layer, entry, ctx, listing) {
  const folder = await checkFolder(layer, entry, ctx, listing);
  if (folder && folder !== "listed") return folder;
  if (!entry || (layer.fallbacks?.length && layer.status !== "ended")) return null;
  return ctx.mapSlot(new URL(layer.source.base).host)(() => {
    if (Date.now() > ctx.mapsUntil) throw new Error("no time left to ask for a map");
    return checkMap(layer, entry, ctx);
  });
}

export const coverageSource = {
  name: "coverage",
  async run(ctx) {
    await ctx.attempt("coverage.json", async () => {
      const prev = (await ctx.store.readJson("coverage.json")) ?? {};
      const latest = (await ctx.store.readJson("latest.json"))?.layers ?? {};
      const listing = ctx.listing ?? dirLister(ctx.http);
      const down = {};
      const sources = {};
      let checked = 0;
      let failed = 0;
      // A layer or service we fail to ask keeps what the last run found out.
      const keep = (into, from, id) => {
        if (from?.[id]) into[id] = from[id];
      };
      const queues = new Map();
      const checks = {
        ...ctx,
        mapSlot: (host) => {
          if (!queues.has(host)) queues.set(host, createLimiter(MAPS_PER_HOST));
          return queues.get(host);
        },
        mapHttp: ctx.mapHttp ?? createHttp({ retries: 0, timeoutMs: MAP_TIMEOUT_MS }),
        mapsUntil: Date.now() + MAP_BUDGET_MS,
      };
      const own = inTurn(
        ctx.layers.filter((l) => l.status !== "unavailable" && l.source.time.code !== "f"),
        Date.now(),
      );
      const jobs = [
        ...own.map((layer) => async () => {
          if (ctx.expired()) return keep(down, prev.down, layer.id);
          const r = await checkOwn(layer, latest[layer.id], checks, listing);
          checked++;
          if (!r) return;
          const before = prev.down?.[layer.id];
          down[layer.id] = { ...r, since: before?.state === r.state ? before.since : ctx.today };
        }),
        ...[...datedSources(ctx.configLayers)].map(([key, source]) => async () => {
          if (ctx.expired()) return keep(sources, prev.sources, key);
          const { url, parse } = coverageRequest(source);
          const text = await ctx.http.text(url);
          const span = text ? parse(text) : null;
          if (!span) throw new Error("no dates in the answer");
          sources[key] = { start: span.start, end: lastDayOf(span.end, source.time.step) };
        }),
      ];
      const names = [
        ...own.map((l) => [down, prev.down, l.id]),
        ...[...datedSources(ctx.configLayers).keys()].map((k) => [sources, prev.sources, k]),
      ];
      await pool(
        jobs.map((run, i) => [run, names[i]]),
        WORKERS,
        async ([run, name]) => {
          try {
            await run();
          } catch (e) {
            failed++;
            keep(...name);
            ctx.log(`  ${name[2]}: ${e.message}`);
          }
        },
      );
      if (!checked && !Object.keys(sources).length) throw new Error(`nothing answered (${failed} errors)`);
      const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
      return {
        body: { down: sorted(down), sources: sorted(sources) },
        note: `${checked}/${own.length} layers checked, ${Object.keys(down).length} without their own data; dates of ${Object.keys(sources).length} services${failed ? `, ${failed} errors` : ""}`,
      };
    });
  },
};
