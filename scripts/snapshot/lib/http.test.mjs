import { describe, expect, it } from "vitest";
import { createHttp, createLimiter, USER_AGENT } from "./http.mjs";

const res = (status, body = "ok") => new Response(body, { status });

describe("createLimiter", () => {
  it("never runs more than max jobs at once", async () => {
    const limit = createLimiter(2);
    let active = 0;
    let peak = 0;
    const job = async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
    };
    await Promise.all(Array.from({ length: 8 }, () => limit(job)));
    expect(peak).toBe(2);
  });
});

describe("createHttp", () => {
  it("sends a generic User-Agent", async () => {
    let seen;
    const http = createHttp({
      fetchImpl: async (_u, init) => {
        seen = init.headers["User-Agent"];
        return res(200);
      },
    });
    expect(await http.text("https://h/x")).toBe("ok");
    expect(seen).toBe(USER_AGENT);
    expect(USER_AGENT).not.toMatch(/@|\/Users\//);
  });
  it("retries a 503 once, then succeeds", async () => {
    let n = 0;
    const http = createHttp({
      retryDelayMs: 1,
      fetchImpl: async () => (++n === 1 ? res(503) : res(200, "fine")),
    });
    expect(await http.text("https://h/x")).toBe("fine");
    expect(n).toBe(2);
  });
  it("retries network errors, then throws", async () => {
    let n = 0;
    const http = createHttp({
      retries: 2,
      retryDelayMs: 1,
      fetchImpl: async () => {
        n++;
        throw new Error("boom");
      },
    });
    await expect(http.text("https://h/x")).rejects.toThrow("boom");
    expect(n).toBe(3);
    expect(http.stats.failures).toBe(1);
  });
  it("treats 404 as an answer, not an error", async () => {
    let n = 0;
    const http = createHttp({ fetchImpl: async () => (n++, res(404)) });
    expect(await http.text("https://h/x")).toBeNull();
    expect(n).toBe(1);
  });
});
