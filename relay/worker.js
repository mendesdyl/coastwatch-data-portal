// CoastWatch Data Portal relay: a small Cloudflare Worker that fetches NOAA pages the browser cannot
// read directly (coastwatch.noaa.gov sends no CORS headers) and returns them with CORS headers.
//
//   GET https://<worker>/?url=<encoded https URL>
//
// It is not an open proxy: https only, allow-listed hosts, GET/HEAD only, capped size and time.
// Variables (all optional, see README.md): ALLOWED_ORIGINS, ALLOWED_HOSTS.
import {
  MAX_BYTES,
  MAX_REDIRECTS,
  TIMEOUT_MS,
  allowedHosts,
  checkTarget,
  corsHeaders,
  corsOrigin,
  methodAllowed,
  parseList,
  tooLarge,
} from "./validate.js";

function json(status, message, headers) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

/** Passes at most `max` bytes, then errors the stream (so an oversized body is cut off, not buffered). */
function capped(body, max) {
  let seen = 0;
  return body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        seen += chunk.byteLength;
        if (seen > max) controller.error(new Error("response too large"));
        else controller.enqueue(chunk);
      },
    }),
  );
}

export default {
  async fetch(request, env) {
    const origin = corsOrigin(request.headers.get("Origin"), parseList(env?.ALLOWED_ORIGINS));
    if (origin === null) return json(403, "Origin not allowed.", {});
    const cors = corsHeaders(origin);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (!methodAllowed(request.method))
      return json(405, "Only GET and HEAD are allowed.", { ...cors, Allow: "GET, HEAD, OPTIONS" });

    const hosts = allowedHosts(env?.ALLOWED_HOSTS);
    const first = checkTarget(new URL(request.url).searchParams.get("url"), hosts);
    if (!first.ok) return json(first.status, first.error, cors);

    let target = first.url;
    let upstream;
    try {
      for (let hop = 0; ; hop++) {
        upstream = await fetch(target.href, {
          method: request.method,
          redirect: "manual",
          headers: {
            Accept: request.headers.get("Accept") ?? "*/*",
            "User-Agent": "coastwatch-portal-relay",
          },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (upstream.status < 300 || upstream.status >= 400 || !upstream.headers.get("Location")) break;
        if (hop >= MAX_REDIRECTS) return json(502, "Too many redirects.", cors);
        const next = checkTarget(new URL(upstream.headers.get("Location"), target).href, hosts);
        if (!next.ok) return json(502, `Redirect refused: ${next.error}`, cors);
        target = next.url;
      }
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      return json(timedOut ? 504 : 502, timedOut ? "Upstream timed out." : "Upstream request failed.", cors);
    }

    if (tooLarge(upstream.headers.get("Content-Length"), MAX_BYTES))
      return json(413, "Response too large.", cors);
    const headers = {
      ...cors,
      "Content-Type": upstream.headers.get("Content-Type") ?? "application/octet-stream",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    };
    const body = request.method === "HEAD" || !upstream.body ? null : capped(upstream.body, MAX_BYTES);
    return new Response(body, { status: upstream.status, headers });
  },
};
