#!/usr/bin/env node
// Live check of the data-access URLs: for one product per time code (and the ERDDAP-only ones),
// walk back from today until the product has data, then request each generated link and record
// the HTTP status. Downloads are not read: the body is cancelled once the headers arrive.
// Writes reports/data-access-live.md. Opt-in (needs network):  LIVE=1 node scripts/check-data-access-live.mjs
/* global AbortController, clearTimeout */
if (process.env.LIVE !== "1") {
  console.log(
    "Set LIVE=1 to run this check against coastwatch.noaa.gov (it makes a few hundred small requests).",
  );
  process.exit(0);
}
const { readFile, writeFile, mkdir } = await import("node:fs/promises");
const path = await import("node:path");
const { createServer } = await import("vite");

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const vite = await createServer({
  root,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "silent",
});
const da = await vite.ssrLoadModule("/src/services/dataAccess.ts");
const { addDays, todayUtc } = await vite.ssrLoadModule("/src/core/dates.ts");

const layers = JSON.parse(
  await readFile(path.join(root, "public/config/layers/gridded.json"), "utf8"),
).layers;
// A small box off Cape Cod keeps subset responses tiny.
const BOX = [-70.5, 41, -69.5, 42];
const UA = { "User-Agent": "coastwatch-portal-rebuild data-access check" };
const MAX_PER_CODE = 1;

/** One product per time code that offers at least one download, plus ERDDAP-only aggregations. */
const picks = [];
const seen = new Map();
for (const l of layers) {
  if (l.status !== "active" || l.source?.type !== "thredds-wms" || !da.hasDownloads(l)) continue;
  const code = l.source.time.code;
  const key = `${code}${da.hasErddap(l) ? "+erddap" : ""}`;
  if ((seen.get(key) ?? 0) >= MAX_PER_CODE) continue;
  seen.set(key, (seen.get(key) ?? 0) + 1);
  picks.push(l);
}
// A product on the second ERDDAP host (AOML).
const aoml = layers.find((l) => l.data?.erddapSubset?.includes("cwcgom.aoml.noaa.gov"));
if (aoml && !picks.includes(aoml)) picks.push(aoml);

async function probe(url, method = "GET") {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 25_000);
  try {
    const r = await fetch(url, { method, headers: UA, redirect: "follow", signal: ctl.signal });
    const info = {
      status: r.status,
      type: r.headers.get("content-type") ?? "",
      length: r.headers.get("content-length"),
    };
    await r.body?.cancel().catch(() => {});
    return info;
  } catch (e) {
    return {
      status: 0,
      type: "",
      length: null,
      error: String(e.name === "AbortError" ? "timeout" : e.message),
    };
  } finally {
    clearTimeout(t);
  }
}

const rows = [];
let failures = 0;
const today = todayUtc();
/** A data response, not THREDDS' or ERDDAP's HTML error page (THREDDS even answers 200 for some). */
const isData = (r) => r.status === 200 && !/text\/html/i.test(r.type);
const probeLink = (link) => probe(link.url, link.method === "fileserver" ? "HEAD" : "GET");

for (const l of picks) {
  const code = l.source.time.code;
  // The date with data: the file for fileServer/NCSS products, the time axis for ERDDAP-only ones.
  let found = null;
  for (let back = 2; back <= 60 && !found; back += back < 14 ? 1 : 3) {
    const date = addDays(today, -back);
    const req = { date, time: null, dateEnd: null };
    const links = da.downloadLinks(l, req, BOX);
    const first = links.find((x) => x.method === "fileserver") ?? links.find((x) => x.method === "erddap");
    if (!first) break;
    if (isData(await probeLink(first))) found = { date, req, links };
  }
  if (!found) {
    rows.push({ id: l.id, code, date: "-", method: "-", status: "no date with data in 60 days", ok: false });
    failures++;
    continue;
  }
  for (const link of found.links) {
    let r = await probeLink(link);
    let date = found.date;
    // ERDDAP's time axis can end before the file's date (weekly/monthly products): step back.
    for (let back = 3; link.method === "erddap" && !isData(r) && back <= 60; back += 3) {
      date = addDays(found.date, -back);
      const alt = da.erddapSubsetUrl(l, { ...found.req, date }, BOX);
      if (!alt) break;
      r = await probeLink(alt);
    }
    const ok = isData(r);
    if (!ok) failures++;
    rows.push({
      id: l.id,
      code,
      date,
      method: link.method,
      status: `${r.status} ${r.type}${r.error ? ` ${r.error}` : ""}${date !== found.date && ok ? ` (file date ${found.date}; ERDDAP needed ${date})` : ""}`,
      ok,
      size: r.length,
      url: link.url,
    });
  }
  const g = da.erddapLink(l, found.req, BOX, "https://coastwatch.noaa.gov/erddap/griddap/");
  if (g) {
    const r = await probe(g);
    const ok = r.status === 200;
    if (!ok) failures++;
    rows.push({
      id: l.id,
      code,
      date: found.date,
      method: "erddap graph",
      status: `${r.status} ${r.type}`,
      ok,
      url: g,
    });
  }
}

const lines = [
  "# Data access: live check",
  "",
  `Run ${new Date().toISOString()} against coastwatch.noaa.gov and cwcgom.aoml.noaa.gov. One product per time code,`,
  `latest date with data (up to 60 days back), box W${BOX[0]} S${BOX[1]} E${BOX[2]} N${BOX[3]}. Bodies are not downloaded.`,
  "",
  `**${rows.length - failures} of ${rows.length} requests returned 200.**`,
  "",
  "| Layer | Code | Date | Method | Result | Size |",
  "| --- | --- | --- | --- | --- | --- |",
  ...rows.map(
    (r) =>
      `| ${r.id} | ${r.code} | ${r.date} | ${r.method} | ${r.ok ? "OK" : "FAIL"} ${r.status} | ${r.size ?? ""} |`,
  ),
  "",
  "## Failed URLs",
  "",
  ...(rows.filter((r) => !r.ok && r.url).length
    ? rows.filter((r) => !r.ok && r.url).map((r) => `- ${r.id} ${r.method}: ${r.url}`)
    : ["None."]),
  "",
];
await mkdir(path.join(root, "reports"), { recursive: true });
await writeFile(path.join(root, "reports/data-access-live.md"), lines.join("\n"));
console.log(lines.slice(4, 6).join("\n"));
await vite.close();
process.exit(failures ? 1 : 0);
