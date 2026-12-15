// Optional CORS relay (app.json → `relay.url`). The site has no backend of its own: the relay is a
// small pass-through Worker kept in `relay/` that anyone may deploy. It is called as
// `${relay.url}?url=<encoded target>` and answers with the target's body plus CORS headers.
// When `relay.url` is null every caller must fall back (a link to ERDDAP, a PNG graph, NOAA's page in a frame).
import type { AppConfig } from "../core/types";

/** The relay base URL, or null when no relay is configured. */
export function relayBase(app: Pick<AppConfig, "relay">): string | null {
  const url = app.relay.url?.trim();
  return url ? url : null;
}

/** The relayed form of `target`, or null when no relay is configured. */
export function relayUrl(app: Pick<AppConfig, "relay">, target: string): string | null {
  const base = relayBase(app);
  if (!base) return null;
  return `${base}${base.includes("?") ? "&" : "?"}url=${encodeURIComponent(target)}`;
}

/** Fetch `target` through the relay; resolves to null (without fetching) when no relay is configured. */
export async function relayFetch(
  app: Pick<AppConfig, "relay">,
  target: string,
  init?: RequestInit,
): Promise<Response | null> {
  const url = relayUrl(app, target);
  return url ? fetch(url, init) : null;
}
