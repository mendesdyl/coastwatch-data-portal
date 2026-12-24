#!/usr/bin/env node
// Opt-in live check of every sub-daily product (needs network):  LIVE=1 node scripts/check-subdaily-live.mjs
// (pnpm check:subdaily-live). For each layer whose time step is finer than a day:
//   thredds-wms: find the newest slot in the THREDDS catalog (the snapshot's finder), build the GetMap
//                request for that slot with OUR time engine and request a small PNG; also request the
//                slot one step later (expected to be missing) so the lag is documented.
//   xyz-time:    read the directory listing (latest.format) for the newest slot and request one tile.
// Writes reports/subdaily-live.md. Concurrency 4, 30 s timeout, generic User-Agent.
if (process.env.LIVE !== "1") {
  console.error("Live check: hits NOAA servers. Re-run with LIVE=1 (pnpm check:subdaily-live sets it).");
  process.exit(0);
}
const { readFile, writeFile, mkdir } = await import("node:fs/promises");
const path = await import("node:path");
const { createServer } = await import("vite");
const { createHttp } = await import("./snapshot/lib/http.mjs");
const { findLatest } = await import("./snapshot/lib/latest.mjs");
const { parseCatalogXml, parseSlotListing } = await import("./snapshot/lib/parsers.mjs");
const { pngStats } = await import("./lib/png-alpha.mjs");

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const vite = await createServer({
  root,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});
const { datedPart, getMapParams } = await vite.ssrLoadModule("/src/map/sources/threddsParams.ts");
const app = JSON.parse(await readFile(new URL("../public/config/app.json", import.meta.url), "utf8"));
const { tileUrl } = await vite.ssrLoadModule("/src/map/sources/xyzTimeParams.ts");
const { parseStep, isSubDaily } = await vite.ssrLoadModule("/src/core/steps.ts");
const { addMinutes } = await vite.ssrLoadModule("/src/core/dates.ts");

const read = async (f) =>
  JSON.parse(await readFile(path.join(root, "public/config/layers", f), "utf8")).layers;
const all = [...(await read("gridded.json")), ...(await read("imagery.json"))];
const layers = all.filter((l) => {
  const t = l.source?.time;
  const s = t && parseStep(t.step);
  return s && isSubDaily(s);
});
const only = process.env.ONLY?.split(",");
const picked = layers.filter((l) => !only || only.includes(l.id));

const http = createHttp({ perHost: 4, timeoutMs: 30_000 });
const now = new Date();
const today = now.toISOString().slice(0, 10);
const WORLD = 20037508.342789244;
const dirCache = new Map();
const listDir = (url) => {
  if (!dirCache.has(url)) {
    dirCache.set(
      url,
      http.text(url).then((xml) => (xml ? new Set(parseCatalogXml(xml).map((d) => d.name)) : null)),
    );
  }
  return dirCache.get(url);
};

function mapUrl(layer, date, time) {
  const dated = datedPart(layer.source, undefined, { date, time });
  const params = getMapParams(layer, { uid: "s", id: layer.id, opacity: 1, visible: true }, dated, app);
  const q = new URLSearchParams({
    SERVICE: "WMS",
    REQUEST: "GetMap",
    ...params,
    CRS: "EPSG:3857",
    BBOX: `${-WORLD},${-WORLD},${WORLD},${WORLD}`,
    WIDTH: "256",
    HEIGHT: "256",
  });
  return { url: `${layer.source.base}${dated.path}?${q}`, file: dated.path.split("/").pop() };
}

async function png(url) {
  const r = await http.request(url);
  const type = r.headers.get("content-type") ?? "";
  if (!type.startsWith("image/")) return { ok: false, status: r.status };
  const st = pngStats(r.body);
  return { ok: true, status: r.status, visible: st.ok ? st.visible / st.total : null };
}

const minutesAgo = (date, time) => Math.round((now - new Date(`${date}T${time ?? "00:00"}:00Z`)) / 60000);

async function probe(layer) {
  const t = layer.source.time;
  const row = { id: layer.id, type: layer.source.type, code: t.code, step: t.step, status: layer.status };
  try {
    if (layer.source.type === "thredds-wms") {
      const found = await findLatest(layer, today, listDir);
      if (!found || found === "unsupported")
        return { ...row, result: "no file", note: "nothing in the catalog window" };
      const time = found.latestTime ?? null;
      const { url, file } = mapUrl(layer, found.latest, time);
      const r = await png(url);
      const step = parseStep(t.step);
      const next = time ? addMinutes(found.latest, time, step.minutes) : null;
      const nextOk =
        next && `${next.date}T${next.time}` <= now.toISOString().slice(0, 16)
          ? (await png(mapUrl(layer, next.date, next.time).url)).ok
          : null;
      return {
        ...row,
        result: r.ok ? (r.visible === 0 ? "empty" : "ok") : "fail",
        latest: found.latest,
        latestTime: time,
        file,
        lag: minutesAgo(found.latest, time),
        visible: r.visible ?? null,
        nextSlotLoads: nextOk,
        note: r.ok ? "" : `GetMap HTTP ${r.status}`,
      };
    }
    const fmt = layer.source.latest;
    if (!fmt?.format) return { ...row, result: "no probe", note: "no latest.listing/format in config" };
    const r = await http.request(fmt.listing);
    const slots = r.status === 200 ? parseSlotListing(r.body.toString("utf8"), fmt.format) : [];
    const last = slots.filter((s) => `${s.date}T${s.time}` <= now.toISOString().slice(0, 16)).at(-1);
    if (!last) return { ...row, result: "no file", note: `listing HTTP ${r.status}` };
    const z = layer.source.grid ? 2 : 2;
    const tile = await http.request(tileUrl(layer.source, { date: last.date, time: last.time }, [z, 1, 1]));
    return {
      ...row,
      result: tile.status === 200 ? "ok" : "fail",
      latest: last.date,
      latestTime: last.time,
      lag: minutesAgo(last.date, last.time),
      note: tile.status === 200 ? "" : `tile HTTP ${tile.status}`,
    };
  } catch (e) {
    return { ...row, result: "error", note: e.message };
  }
}

const results = [];
let next = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (next < picked.length) {
      const i = next++;
      results[i] = await probe(picked[i]);
      console.log(
        `${results[i].id.padEnd(26)} ${results[i].result.padEnd(8)} ${results[i].latest ?? ""} ${results[i].latestTime ?? ""} ${results[i].note ?? ""}`,
      );
    }
  }),
);
await vite.close();

const cnt = (f) => results.filter(f).length;
const md = [
  "# Sub-daily products: live check",
  "",
  `Run ${now.toISOString()} by \`node scripts/check-subdaily-live.mjs\` (\`pnpm check:subdaily-live\`). For each layer with a step finer than a day: find its newest slot (THREDDS catalog listing, or the imagery directory listing), request that slot with OUR time engine (a 256x256 world GetMap, or one tile), and note how many minutes old that slot is ("lag") and whether the next slot already loads.`,
  "",
  `Layers: ${results.length}. ok: ${cnt((r) => r.result === "ok")}. ended: ${cnt((r) => r.status === "ended")}. no file: ${cnt((r) => r.result === "no file")}. other problems: ${cnt((r) => ["fail", "error", "empty"].includes(r.result))}.`,
  "",
  "| Layer | Code | Step | Status | Result | Newest slot (UTC) | Lag (min) | Next slot loads | Note |",
  "|---|---|---|---|---|---|---|---|---|",
  ...results.map(
    (r) =>
      `| ${r.id} | ${r.code} | ${r.step} | ${r.status} | ${r.result} | ${r.latest ? `${r.latest} ${r.latestTime ?? ""}` : "-"} | ${r.lag ?? "-"} | ${r.nextSlotLoads ?? "-"} | ${r.note ?? ""} |`,
  ),
  "",
].join("\n");
await mkdir(path.join(root, "reports"), { recursive: true });
await writeFile(path.join(root, "reports/subdaily-live.md"), md);
console.log("wrote reports/subdaily-live.md");
