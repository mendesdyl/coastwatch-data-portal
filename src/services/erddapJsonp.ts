// Reads an ERDDAP table from a server that sends no CORS header, with ERDDAP's own JSONP (`&.jsonp=name`).
// The answer is a script, so it never runs in this app's origin: it runs in a hidden
// `<iframe sandbox="allow-scripts">` (opaque origin) whose own CSP allows that one host, and the table comes
// back by postMessage. What arrives is untrusted data: checked for shape here, rendered only as text.
// Only hosts with `hosts.<host>.jsonp: true` in app.json.
import { isJsonpHost } from "../core/config";
import type { AppConfig } from "../core/types";

export type Cell = string | number | boolean | null;

export interface ErddapTable {
  columnNames: string[];
  columnUnits: (string | null)[];
  rows: Cell[][];
}

const CALLBACK = "cwjsonp";
export const DEFAULT_TIMEOUT_MS = 15_000;

const attr = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The frame's whole document. A missing date answers 404 (script error); an HTML page never calls back. */
export function jsonpDocument(url: string, id: string): string {
  const src = `${url}${url.includes("?") ? "&" : "?"}.jsonp=${CALLBACK}`;
  const safeId = JSON.stringify(id).replace(/</g, "\\u003c");
  return [
    '<!doctype html><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' ${attr(new URL(url).origin)}">`,
    '<meta name="referrer" content="no-referrer">',
    `<script>var sent=false;function send(m){if(sent)return;sent=true;m.id=${safeId};parent.postMessage(m,"*")}`,
    `function ${CALLBACK}(a){send({table:a&&a.table})}function fail(){send({error:true})}</script>`,
    `<script src="${attr(src)}" onload="fail()" onerror="fail()"></script>`,
  ].join("");
}

const isCell = (v: unknown): v is Cell => v === null || ["string", "number", "boolean"].includes(typeof v);

/** A message from the frame: the table, an error, or null when the message is not this request's. */
export function replyOf(data: unknown, id: string): { table: ErddapTable } | { error: string } | null {
  if (!data || typeof data !== "object" || (data as { id?: unknown }).id !== id) return null;
  const { table, error } = data as { table?: unknown; error?: unknown };
  if (error) return { error: "ERDDAP has no answer" };
  const bad = { error: "not an ERDDAP table" };
  if (!table || typeof table !== "object") return bad;
  const { columnNames: names, columnUnits: units, rows } = table as Record<string, unknown>;
  if (!Array.isArray(names) || !names.every((n): n is string => typeof n === "string")) return bad;
  if (units !== undefined && !Array.isArray(units)) return bad;
  const list: unknown[] = units ?? names.map(() => null);
  if (!list.every((u): u is string | null => u === null || typeof u === "string")) return bad;
  const isRow = (r: unknown): r is Cell[] => Array.isArray(r) && r.length === names.length && r.every(isCell);
  if (!Array.isArray(rows) || !rows.every(isRow)) return bad;
  return { table: { columnNames: names, columnUnits: list, rows } };
}

let requests = 0;

export function readErddap(
  app: AppConfig,
  url: string,
  signal: AbortSignal,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<ErddapTable> {
  if (!url.startsWith("https://") || !isJsonpHost(app, url))
    return Promise.reject(new Error("host does not share values"));
  if (signal.aborted) return Promise.reject(new DOMException("aborted", "AbortError"));
  return new Promise((resolve, reject) => {
    const id = `erddap-${++requests}-${Math.random().toString(36).slice(2)}`;
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.title = "ERDDAP request";
    frame.dataset["erddapRequest"] = "";
    frame.hidden = true;
    frame.srcdoc = jsonpDocument(url, id);

    const finish = (done: () => void) => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      signal.removeEventListener("abort", onAbort);
      frame.remove();
      done();
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow) return;
      const reply = replyOf(e.data, id);
      if (!reply) return;
      finish(() => ("table" in reply ? resolve(reply.table) : reject(new Error(reply.error))));
    };
    const onAbort = () => finish(() => reject(new DOMException("aborted", "AbortError")));
    const timer = setTimeout(() => finish(() => reject(new Error("ERDDAP is too slow"))), timeoutMs);
    window.addEventListener("message", onMessage);
    signal.addEventListener("abort", onAbort);
    document.body.append(frame);
  });
}
