// Polite HTTP for the snapshot scripts: generic User-Agent, per-host concurrency limit, timeout, retries.
export const USER_AGENT = "coastwatch-portal-rebuild snapshot-bot";

/** Counting semaphore. */
export function createLimiter(max) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= max || queue.length === 0) return;
    active++;
    queue.shift()();
  };
  return async (fn) => {
    await new Promise((resolve) => {
      queue.push(resolve);
      next();
    });
    try {
      return await fn();
    } finally {
      active--;
      next();
    }
  };
}

/**
 * @param {{ perHost?: number, timeoutMs?: number, retries?: number, fetchImpl?: typeof fetch, retryDelayMs?: number }} [opts]
 */
export function createHttp(opts = {}) {
  const { perHost = 6, timeoutMs = 60_000, retries = 1, retryDelayMs = 1500, fetchImpl = fetch } = opts;
  const limiters = new Map();
  const stats = { requests: 0, bytes: 0, failures: 0 };
  const limiterFor = (host) => {
    if (!limiters.has(host)) limiters.set(host, createLimiter(perHost));
    return limiters.get(host);
  };

  /** GET (or HEAD) with limits. Resolves `{status, ok, body: Buffer|null, headers}`; throws only after retries on network errors. */
  async function request(url, { method = "GET", timeout = timeoutMs } = {}) {
    const host = new URL(url).host;
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await limiterFor(host)(async () => {
          stats.requests++;
          const r = await fetchImpl(url, {
            method,
            headers: { "User-Agent": USER_AGENT },
            signal: AbortSignal.timeout(timeout),
            redirect: "follow",
          });
          const body = method === "HEAD" ? null : Buffer.from(await r.arrayBuffer());
          if (body) stats.bytes += body.length;
          return { status: r.status, ok: r.ok, body, headers: r.headers };
        });
        // 5xx and 429 are worth another try; 4xx is an answer.
        if (res.status >= 500 || res.status === 429) {
          lastError = new Error(`HTTP ${res.status}`);
          if (attempt < retries) {
            await new Promise((r) => setTimeout(r, retryDelayMs * (attempt + 1)));
            continue;
          }
        }
        return res;
      } catch (e) {
        lastError = e;
        if (attempt < retries) await new Promise((r) => setTimeout(r, retryDelayMs * (attempt + 1)));
      }
    }
    stats.failures++;
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  return {
    request,
    stats,
    /** Text body, or null for a non-2xx answer (404 etc). Network failures throw. */
    async text(url, o) {
      const r = await request(url, o);
      return r.ok && r.body ? r.body.toString("utf8") : null;
    },
    async head(url, o) {
      return request(url, { ...o, method: "HEAD" });
    },
  };
}
