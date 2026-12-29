// Opt-in live check (LIVE=1 pnpm vitest run src/services/erddapJsonp.live.test.ts): every host marked
// `jsonp: true` in app.json must still answer ERDDAP's `.json?…&.jsonp=name` with a script that calls
// name({table: {columnNames, columnUnits, rows}}), the shape services/erddapJsonp.ts reads. Each host is asked
// for its own dataset list (one row), so no layer's dates are involved.
import https from "node:https";
import { describe, expect, it } from "vitest";
import app from "../../public/config/app.json";
import { replyOf } from "./erddapJsonp";

const get = (url: string) =>
  new Promise<{ status: number; type: string; body: string }>((resolve, reject) => {
    https
      .get(url, { headers: { "user-agent": "coastwatch-portal-live-check" } }, (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (c: string) => (body += c));
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, type: String(res.headers["content-type"] ?? ""), body }),
        );
      })
      .on("error", reject);
  });

const hosts = Object.entries(app.hosts as Record<string, { jsonp?: boolean }>)
  .filter(([, h]) => h.jsonp)
  .map(([host]) => host);

describe.skipIf(!process.env["LIVE"])("ERDDAP JSONP against the live hosts", () => {
  it.each(hosts)("%s answers a table through the callback", { timeout: 60_000 }, async (host) => {
    const url =
      `https://${host}/erddap/tabledap/allDatasets.json?datasetID,minTime,maxTime` +
      `&datasetID=%22allDatasets%22&.jsonp=cwjsonp`;
    const res = await get(url);
    expect(res.status).toBe(200);
    expect(res.type).toMatch(/javascript/);
    const m = /^cwjsonp\(([\s\S]*)\)\s*;?\s*$/.exec(res.body);
    expect(m, res.body.slice(0, 200)).not.toBeNull();
    const reply = replyOf({ id: "x", table: (JSON.parse(m![1]!) as { table: unknown }).table }, "x");
    expect(reply).toMatchObject({ table: { columnNames: ["datasetID", "minTime", "maxTime"] } });
  });
});
