import { describe, expect, it } from "vitest";
import { activeNotices, criticalNotices, isActive, parseBound, safeLinks, type Notice } from "./notices";

const n = (id: string, extra: Partial<Notice> = {}): Notice => ({
  id,
  severity: "info",
  title: id,
  text: id,
  dismissible: true,
  ...extra,
});
const at = (s: string) => new Date(s);

describe("parseBound", () => {
  it("treats a bare end date as the whole day", () => {
    expect(parseBound("2026-03-02", "start")).toBe(Date.UTC(2026, 2, 2));
    expect(parseBound("2026-03-02", "end")).toBe(Date.UTC(2026, 2, 3) - 1);
  });
  it("keeps a date-time as given and ignores junk", () => {
    expect(parseBound("2026-03-02T12:00:00Z", "end")).toBe(Date.UTC(2026, 2, 2, 12));
    expect(parseBound("soon", "start")).toBeNull();
    expect(parseBound(undefined, "end")).toBeNull();
  });
});

describe("isActive", () => {
  it("is open on both ends when no dates are given", () => {
    expect(isActive({}, at("2030-01-01T00:00:00Z"))).toBe(true);
  });
  it("includes the start and end days", () => {
    const x = { start: "2026-03-01", end: "2026-03-03" };
    expect(isActive(x, at("2026-02-28T23:59:59Z"))).toBe(false);
    expect(isActive(x, at("2026-03-01T00:00:00Z"))).toBe(true);
    expect(isActive(x, at("2026-03-03T23:59:59Z"))).toBe(true);
    expect(isActive(x, at("2026-03-04T00:00:00Z"))).toBe(false);
  });
  it("supports only a start or only an end", () => {
    expect(isActive({ start: "2026-03-01" }, at("2026-02-01T00:00:00Z"))).toBe(false);
    expect(isActive({ start: "2026-03-01" }, at("2040-01-01T00:00:00Z"))).toBe(true);
    expect(isActive({ end: "2026-03-01" }, at("2026-02-01T00:00:00Z"))).toBe(true);
  });
});

describe("activeNotices", () => {
  const now = at("2026-03-02T10:00:00Z");
  const list = [
    n("old", { end: "2026-03-01" }),
    n("future", { start: "2026-03-03" }),
    n("info"),
    n("crit", { severity: "critical" }),
    n("warn", { severity: "warning" }),
  ];
  it("keeps what is active today, critical first", () => {
    expect(activeNotices(list, now).map((x) => x.id)).toEqual(["crit", "warn", "info"]);
  });
  it("hides dismissed ones, but only if they can be dismissed", () => {
    const l = [n("a"), n("b", { dismissible: false })];
    expect(activeNotices(l, now, new Set(["a", "b"])).map((x) => x.id)).toEqual(["b"]);
  });
  it("lists critical notices for Help even when dismissed", () => {
    expect(criticalNotices(list, now).map((x) => x.id)).toEqual(["crit"]);
  });
  it("drops non-http links", () => {
    expect(
      safeLinks([
        { text: "a", url: "https://x.test" },
        { text: "b", url: "javascript:alert(1)" },
      ]),
    ).toEqual([{ text: "a", url: "https://x.test" }]);
    expect(safeLinks(undefined)).toEqual([]);
  });
});
