// @vitest-environment happy-dom
// Opt-in live check (LIVE=1 pnpm vitest run src/services/l2search.live.test.ts): runs a few real
// searches from Node (no CORS there), parses them with the app's parser and writes reports/l2search-live.md.
import https from "node:https";
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import l2config from "../../public/config/l2search.json";
import type { L2SearchConfig } from "../core/types";
import {
  buildFootprintUrl,
  buildSearchUrl,
  parseFootprintKml,
  parseResultsHtml,
  pickProduct,
} from "./l2search";

const cfg = l2config as unknown as L2SearchConfig;
const UA = { "user-agent": "coastwatch-portal-l2-live-check" };
// node:https, not fetch: the happy-dom environment's fetch enforces CORS, which Node itself doesn't.
const get = (url: string) =>
  new Promise<{ status: number; text: string }>((resolve, reject) => {
    https
      .get(encodeURI(url), { headers: UA }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }),
        );
      })
      .on("error", reject);
  });
const days = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

// Products with recent data when this was written (S-NPP SST, S-1A and others have none now).
const BIG = [
  [-85, 20],
  [-60, 20],
  [-60, 45],
  [-85, 45],
  [-85, 20],
];
const CASES = [
  { sc: "n20", product: "n20nrtcolor", span: 40, shape: { type: "point", lon: -70.5, lat: 40.2 } },
  { sc: "s1c", product: "nrcsC", span: 30, shape: { type: "polygon", ring: BIG } },
  { sc: "s2b", product: "S2btruecolor", span: 300, shape: { type: "point", lon: -76.3, lat: 37 } },
  { sc: "s3a", product: "s3anrtcolor", span: 300, shape: { type: "point", lon: -70.5, lat: 40.2 } },
] as const;

describe.skipIf(!process.env["LIVE"])("L2 search against the live CGI", () => {
  it("returns parseable results and honours (or ignores) offset", { timeout: 120_000 }, async () => {
    const lines = ["# L1/L2 search live check", "", `Run ${new Date().toISOString()}`, ""];
    lines.push(
      "| Case | Granules | With thumbnail | With NetCDF | Fetched footprint | offset=12 same as 0 |",
      "|---|---|---|---|---|---|",
    );
    let anyResults = false;
    for (const c of CASES) {
      const sc = cfg.spacecraft.find((s) => s.id === c.sc);
      if (!sc) throw new Error(c.sc);
      const q = {
        shape: c.shape as never,
        product: pickProduct(sc, c.product),
        from: days(c.span),
        to: days(1),
      };
      const a = await get(buildSearchUrl(cfg.cgi.search, q));
      const b = await get(buildSearchUrl(cfg.cgi.search, { ...q, offset: 12 }));
      expect(a.status).toBe(200);
      const pa = parseResultsHtml(a.text);
      const pb = parseResultsHtml(b.text);
      let fp = "n/a";
      const first = pa.results[0];
      if (first) {
        anyResults = true;
        const k = await get(buildFootprintUrl(cfg.cgi.footprint, first.dataId));
        fp = `${parseFootprintKml(k.text).length} ring(s)`;
        expect(first.thumbnail ?? first.png).toMatch(/^https:/);
      }
      lines.push(
        `| ${sc.label} ${c.product} | ${pa.results.length} | ${pa.results.filter((r) => r.thumbnail).length} | ${pa.results.filter((r) => r.netcdf).length} | ${fp} | ${pa.results.length === pb.results.length && pa.results[0]?.dataId === pb.results[0]?.dataId} |`,
      );
    }
    mkdirSync("reports", { recursive: true });
    writeFileSync("reports/l2search-live.md", lines.join("\n") + "\n");
    expect(anyResults).toBe(true);
  });
});
