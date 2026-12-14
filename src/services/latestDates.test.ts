import { describe, expect, it, vi } from "vitest";
import { createStore } from "../core/store";
import { addLayer } from "../core/actions";
import type { AppState, Config, LayerConfig } from "../core/types";
import {
  applyLatestDate,
  createLatestDates,
  formatDay,
  formatLatest,
  loadLatestDates,
  noLatestDates,
  watchLatestNotices,
} from "./latestDates";

const latest = createLatestDates({
  generated: "x",
  layers: {
    lag: { latest: "2026-12-10" },
    fresh: { latest: "2026-12-13" },
    hourly: { latest: "2026-12-11", latestTime: "23:50" },
  },
});
const base: AppState = {
  view: { center: [0, 0], zoom: 2 },
  date: "2026-12-12",
  time: null,
  dateEnd: null,
  basemap: "b",
  layers: [],
  selected: null,
};
const withLayer = (id: string, s = base) => addLayer(s, () => ({ id }) as LayerConfig, id);
const config = { layers: new Map([["lag", { id: "lag", title: "Lagging layer" }]]) } as unknown as Config;

describe("latest dates service", () => {
  it("looks up entries and ignores missing ones", () => {
    expect(latest.latestFor("lag")?.latest).toBe("2026-12-10");
    expect(latest.latestFor("nope")).toBeUndefined();
    expect(latest.latestFor("toString")).toBeUndefined();
    expect(createLatestDates(null).latestFor("lag")).toBeUndefined();
  });
  it("loads once through the client and survives failures", async () => {
    const client = {
      latest: vi.fn(async () => ({ generated: "x", layers: { a: { latest: "2026-01-02" } } })),
    };
    expect((await loadLatestDates(client)).latestFor("a")?.latest).toBe("2026-01-02");
    expect((await loadLatestDates({ latest: async () => null })).latestFor("a")).toBeUndefined();
    expect(
      (await loadLatestDates({ latest: async () => Promise.reject(new Error("x")) })).latestFor("a"),
    ).toBeUndefined();
  });
  it("formats dates", () => {
    expect(formatDay("2026-12-11")).toBe("11 Dec 2026");
    expect(formatLatest({ latest: "2026-12-11", latestTime: "23:50" })).toBe("11 Dec 2026 23:50 UTC");
  });
});

describe("applyLatestDate (initial date)", () => {
  it("starts at the first layer's latest date when it lags the default", () => {
    expect(applyLatestDate(withLayer("lag"), latest, false).date).toBe("2026-12-10");
  });
  it("uses latestTime for sub-daily layers", () => {
    const s = applyLatestDate(withLayer("hourly"), latest, false);
    expect([s.date, s.time]).toEqual(["2026-12-11", "23:50"]);
  });
  it("keeps the default when the layer is current, has no entry, or there is no snapshot", () => {
    expect(applyLatestDate(withLayer("fresh"), latest, false).date).toBe("2026-12-12");
    expect(applyLatestDate(withLayer("other"), latest, false).date).toBe("2026-12-12");
    expect(applyLatestDate(withLayer("lag"), noLatestDates, false).date).toBe("2026-12-12");
    expect(applyLatestDate(base, latest, false)).toBe(base);
  });
  it("never overrides a date from the URL", () => {
    expect(applyLatestDate(withLayer("lag"), latest, true).date).toBe("2026-12-12");
  });
});

describe("watchLatestNotices", () => {
  const setup = () => {
    const store = createStore(base);
    const push = vi.fn();
    const clearFor = vi.fn();
    watchLatestNotices(store, config, latest, { push, clearFor });
    return { store, push, clearFor };
  };
  it("announces a lagging layer with an action that moves the date", () => {
    const { store, push } = setup();
    store.update((s) => withLayer("lag", s));
    expect(push).toHaveBeenCalledTimes(1);
    const msg = push.mock.calls[0]![0];
    expect(msg.text).toBe("Lagging layer: newest data is 10 Dec 2026");
    expect(store.get().date).toBe("2026-12-12");
    msg.action.run();
    expect(store.get().date).toBe("2026-12-10");
  });
  it("stays quiet for current layers, unknown layers and dates at or before latest", () => {
    const { store, push } = setup();
    store.update((s) => withLayer("fresh", s));
    store.update((s) => withLayer("other", s));
    expect(push).not.toHaveBeenCalled();
  });
  it("clears when the date moves back or the layer is removed", () => {
    const { store, clearFor } = setup();
    store.update((s) => withLayer("lag", s));
    store.update((s) => ({ ...s, date: "2026-12-09" }));
    expect(clearFor).toHaveBeenCalledTimes(1);
  });
});
