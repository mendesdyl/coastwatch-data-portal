// Opt-in live check (LIVE=1 pnpm vitest run src/services/pointFrame.live.test.ts): one real `.xhtml` request per
// ERDDAP host named in the layer config. A host marked `frame: true` in app.json must answer 200 as
// application/xhtml+xml with no X-Frame-Options and no CSP frame-ancestors; a host that forbids framing must not be
// marked. Writes reports/point-frame-live.md and fails when a host's `frame` setting no longer matches.
import https from "node:https";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import app from "../../public/config/app.json";
import type { LayerConfig } from "../core/types";
import { pointErddapUrl } from "./timeseries";

const UA = { "user-agent": "coastwatch-portal-frame-live-check" };
const head = (url: string) =>
  new Promise<{ status: number; headers: Record<string, string | string[] | undefined> }>(
    (resolve, reject) => {
      https
        .get(url, { headers: UA }, (res) => {
          res.resume();
          res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers }));
        })
        .on("error", reject);
    },
  );

/** One sample point URL (.xhtml) per ERDDAP host used by the layer config. */
function samples(): Map<string, string> {
  const dir = new URL("../../public/config/layers/", import.meta.url);
  const out = new Map<string, string>();
  for (const f of readdirSync(dir)) {
    const json = JSON.parse(readFileSync(new URL(f, dir), "utf8")) as { layers?: LayerConfig[] };
    for (const cfg of json.layers ?? []) {
      const url = pointErddapUrl(cfg, "2026-01-15", -70.5, 40.2, "xhtml");
      if (url && !out.has(new URL(url).host)) out.set(new URL(url).host, url);
    }
  }
  return out;
}

describe.skipIf(!process.env["LIVE"])("ERDDAP .xhtml framing against the live hosts", () => {
  it("each host's frame setting matches what it sends", { timeout: 300_000 }, async () => {
    const hosts = app.hosts as Record<string, { frame?: boolean }>;
    const lines = ["# Point popup frame live check", "", `Run ${new Date().toISOString()}`, ""];
    lines.push(
      "| Host | frame in app.json | Status | Content-Type | X-Frame-Options | frame-ancestors | OK |",
    );
    lines.push("|---|---|---|---|---|---|---|");
    const bad: string[] = [];
    for (const [host, url] of samples()) {
      const configured = hosts[host]?.frame === true;
      const res = await head(url);
      const xfo = String(res.headers["x-frame-options"] ?? "");
      const csp = String(res.headers["content-security-policy"] ?? "");
      const ancestors = /frame-ancestors[^;]*/i.exec(csp)?.[0] ?? "";
      const type = String(res.headers["content-type"] ?? "");
      const frameable = res.status === 200 && type.startsWith("application/xhtml+xml") && !xfo && !ancestors;
      // Marked frameable but is not: broken frame. Forbids framing is expected for unmarked hosts.
      const ok = configured ? frameable : true;
      if (!ok) bad.push(host);
      const note = !configured && frameable ? " (could be marked frame: true)" : "";
      lines.push(
        `| ${host} | ${configured} | ${res.status} | ${type} | ${xfo || "-"} | ${ancestors || "-"} | ${ok ? "yes" : "NO"}${note} |`,
      );
    }
    mkdirSync("reports", { recursive: true });
    writeFileSync("reports/point-frame-live.md", lines.join("\n") + "\n");
    expect(bad, "hosts marked frame: true that can no longer be framed").toEqual([]);
  });
});
