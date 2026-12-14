import { describe, expect, it } from "vitest";
import { addDays, addMinutes, addMonths, fromCompact, isIsoDate, isIsoTime, todayUtc } from "./dates";

describe("dates", () => {
  it("validates ISO dates, including impossible days", () => {
    expect(isIsoDate("2026-12-14")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("20261214")).toBe(false);
  });
  it("validates times", () => {
    expect(isIsoTime("18:30")).toBe(true);
    expect(isIsoTime("24:00")).toBe(false);
  });
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
  });
  it("adds months, clamping the day", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
  });
  it("adds minutes across midnight", () => {
    expect(addMinutes("2026-12-14", "23:50", 10)).toEqual({ date: "2026-12-15", time: "00:00" });
  });
  it("parses compact legacy dates", () => {
    expect(fromCompact("20261212")).toBe("2026-12-12");
    expect(fromCompact("20261332")).toBeNull();
  });
  it("gives today in UTC", () => {
    expect(todayUtc(new Date("2026-12-14T23:59:00-05:00"))).toBe("2026-12-15");
  });
});
