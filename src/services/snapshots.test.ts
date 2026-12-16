import { describe, expect, it, vi } from "vitest";
import { createSnapshotClient, within } from "./snapshots";

const res = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;

describe("snapshot client", () => {
  it("loads from <base>/<snapshotsPath> and caches per file", async () => {
    const get = vi.fn(async () => res({ generated: "x", layers: { sla: { latest: "2026-12-13" } } }));
    const c = createSnapshotClient("/portal/", "snapshots/", get);
    expect((await c.latest())?.layers.sla?.latest).toBe("2026-12-13");
    await c.latest();
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("/portal/snapshots/latest.json");
    expect(c.url("kml/ndbc.kml")).toBe("/portal/snapshots/kml/ndbc.kml");
  });
  it("returns null when a snapshot is missing or the request fails", async () => {
    const c = createSnapshotClient("/", "snapshots/", async (u) =>
      u.includes("sectors") ? res(null, false) : Promise.reject(new Error("offline")),
    );
    expect(await c.sectors("chl750-viirsv")).toBeNull();
    expect(await c.latest()).toBeNull();
  });
  it("fetches erddap.json only when first asked, then from the cache", async () => {
    const body = { generated: "x", datasets: { a: { maxTime: "2026-12-11T12:00:00Z", timeSpacing: 86400 } } };
    const get = vi.fn(async () => res(body));
    const c = createSnapshotClient("/", "snapshots/", get);
    expect(get).not.toHaveBeenCalled();
    expect((await c.erddap())?.datasets.a?.maxTime).toBe("2026-12-11T12:00:00Z");
    await c.erddap();
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("/snapshots/erddap.json");
  });
});

describe("within", () => {
  it("gives the value when it comes in time, else the fallback", async () => {
    vi.useFakeTimers();
    try {
      const fast = within(Promise.resolve("v"), 100, "late");
      const slow = within(new Promise<string>(() => {}), 100, "late");
      const failed = within(Promise.reject(new Error("x")), 100, "late");
      await vi.advanceTimersByTimeAsync(150);
      expect(await fast).toBe("v");
      expect(await slow).toBe("late");
      expect(await failed).toBe("late");
    } finally {
      vi.useRealTimers();
    }
  });
});
