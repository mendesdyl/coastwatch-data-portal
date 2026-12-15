// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { TOUR_SEEN_KEY } from "../services/tourState";
import type { AppContext } from "./context";
import { noticesDue } from "./overlays";

const ctx = (over: { tour?: boolean; notices?: unknown[] }) =>
  ({
    config: {
      tour: over.tour ? { steps: [{ id: "a" }], prompt: {} } : undefined,
      notices: { notices: over.notices ?? [] },
    },
  }) as unknown as AppContext;

const notice = (extra: object = {}) => ({
  id: "n1",
  severity: "info",
  title: "t",
  text: "x",
  dismissible: true,
  ...extra,
});

describe("noticesDue (when the banner module is worth loading)", () => {
  beforeEach(() => localStorage.clear());

  it("is false with no notice and no tour prompt", () => {
    expect(noticesDue(ctx({}))).toBe(false);
  });
  it("is true for the first-visit tour prompt, false once the tour was seen", () => {
    expect(noticesDue(ctx({ tour: true }))).toBe(true);
    localStorage.setItem(TOUR_SEEN_KEY, "1");
    expect(noticesDue(ctx({ tour: true }))).toBe(false);
  });
  it("is true for an active notice, false for an expired one", () => {
    const now = new Date("2026-03-02T12:00:00Z");
    expect(noticesDue(ctx({ notices: [notice({ end: "2026-03-02" })] }), now)).toBe(true);
    expect(noticesDue(ctx({ notices: [notice({ end: "2026-03-01" })] }), now)).toBe(false);
  });
});
