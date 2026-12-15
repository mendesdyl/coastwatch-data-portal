// Request validation for the relay Worker. Pure functions with no Workers APIs, so Vitest can run
// them in Node (relay/validate.test.ts). The Worker (worker.js) does the fetching.

/** Hosts the relay will fetch from by default: the NOAA hosts whose data the portal reads. */
export const DEFAULT_HOSTS = [
  "coastwatch.noaa.gov",
  "www.star.nesdis.noaa.gov",
  "star.nesdis.noaa.gov",
  "oceanwatch.aoml.noaa.gov",
];

/** Largest response body passed on, in bytes. */
export const MAX_BYTES = 8 * 1024 * 1024;
/** Longest wait for the upstream server, in milliseconds. */
export const TIMEOUT_MS = 20_000;
/** Redirects followed (each one re-checked against the allow-list). */
export const MAX_REDIRECTS = 3;
const MAX_URL_LENGTH = 4096;

/** "a, b ,c" → ["a", "b", "c"]; empty or missing → []. */
export function parseList(value) {
  return String(value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The allow-list: the defaults plus any hosts named in the ALLOWED_HOSTS variable. */
export function allowedHosts(extra) {
  return [...new Set([...DEFAULT_HOSTS, ...parseList(extra).map((h) => h.toLowerCase())])];
}

/** The relay only reads: GET and HEAD (and OPTIONS for CORS preflight, answered without fetching). */
export function methodAllowed(method) {
  return method === "GET" || method === "HEAD";
}

/**
 * Check the `url` parameter. Returns `{ ok: true, url }` for an https URL on an allow-listed host (exact
 * match, default port, no credentials, no IP literal), else `{ ok: false, status, error }`.
 */
export function checkTarget(raw, hosts) {
  if (!raw) return { ok: false, status: 400, error: "Missing url parameter." };
  if (raw.length > MAX_URL_LENGTH) return { ok: false, status: 414, error: "url is too long." };
  let url;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, status: 400, error: "url is not a valid absolute URL." };
  }
  if (url.protocol !== "https:") return { ok: false, status: 400, error: "Only https: targets are allowed." };
  if (url.username || url.password)
    return { ok: false, status: 400, error: "Credentials in the URL are not allowed." };
  if (url.port && url.port !== "443")
    return { ok: false, status: 403, error: "Only the default https port is allowed." };
  const host = url.hostname.toLowerCase();
  if (/^[\d.]+$/.test(host) || host.includes(":"))
    return { ok: false, status: 403, error: "IP addresses are not allowed." };
  if (!hosts.includes(host)) return { ok: false, status: 403, error: `Host not allowed: ${host}` };
  return { ok: true, url };
}

/**
 * The Access-Control-Allow-Origin value for a request: "*" when the list is empty or holds "*", the
 * request's own origin when it is listed, else null (the request is refused).
 */
export function corsOrigin(requestOrigin, allowed) {
  if (allowed.length === 0 || allowed.includes("*")) return "*";
  return requestOrigin && allowed.includes(requestOrigin) ? requestOrigin : null;
}

/** CORS response headers for an allowed origin. */
export function corsHeaders(origin) {
  const h = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Accept, Content-Type",
    "Access-Control-Max-Age": "86400",
  };
  if (origin !== "*") h["Vary"] = "Origin";
  return h;
}

/** True when a Content-Length header already shows the body is over the cap. */
export function tooLarge(contentLength, max = MAX_BYTES) {
  const n = Number(contentLength);
  return Number.isFinite(n) && n > max;
}
