import { describe, expect, it, vi } from "vitest";
import {
  COMMIT_DELAY_MS,
  KEY_STEP,
  KEY_STEP_LARGE,
  debounce,
  handleAria,
  handlePositions,
  keyHandle,
  moveHandle,
  nearestHandle,
  pointerToPosition,
  trackRange,
  valueText,
} from "./paletteWindow";
import { tempView } from "../../core/temperature";

const lin = { min: 0, max: 100 };
const log = { min: 0.01, max: 100 };

describe("handlePositions / pointerToPosition", () => {
  it("maps linear values to positions", () => {
    expect(handlePositions([25, 75], lin, "linear")).toEqual([250, 750]);
  });
  it("maps log values to positions (two decades each side of 1)", () => {
    expect(handlePositions([0.1, 10], log, "log")).toEqual([250, 750]);
  });
  it("clamps the pointer to the track", () => {
    expect(pointerToPosition(50, 100, 200)).toBe(0);
    expect(pointerToPosition(150, 100, 200)).toBe(250);
    expect(pointerToPosition(900, 100, 200)).toBe(1000);
    expect(pointerToPosition(10, 0, 0)).toBe(0);
  });
});

describe("moveHandle", () => {
  it("moves the min handle and keeps the max exactly", () => {
    expect(moveHandle("min", 100, [25.123456, 75.654321], lin, "linear")).toEqual([10, 75.654321]);
  });
  it("moves on a log scale", () => {
    expect(moveHandle("max", 750, [0.1, 50], log, "log")).toEqual([0.1, 10]);
  });
  it("cannot cross: the min handle stops one step short of the max", () => {
    const r = moveHandle("min", 900, [25, 75], lin, "linear");
    expect(r[0]).toBeLessThan(r[1]);
    expect(r[1]).toBe(75);
    expect(r[0]).toBeCloseTo(74.9, 5);
  });
  it("cannot cross the other way", () => {
    const r = moveHandle("max", 0, [25, 75], lin, "linear");
    expect(r[0]).toBe(25);
    expect(r[1]).toBeCloseTo(25.1, 5);
  });
  it("clamps to the bar ends", () => {
    expect(moveHandle("min", -50, [25, 75], lin, "linear")[0]).toBe(0);
    expect(moveHandle("max", 5000, [25, 75], lin, "linear")[1]).toBe(100);
  });
  it("never returns an empty range", () => {
    const tiny = { min: 271, max: 271.001 };
    const r = moveHandle("min", 999, [271, 271.0005], tiny, "linear");
    expect(r[0]).toBeLessThan(r[1]);
  });
});

describe("keyHandle", () => {
  const range: [number, number] = [20, 80];
  it("arrows step a little, Shift and Page keys a lot", () => {
    expect(keyHandle("max", "ArrowRight", false, range, lin, "linear")?.[1]).toBeCloseTo(
      80 + (KEY_STEP / 1000) * 100,
      5,
    );
    expect(keyHandle("max", "ArrowLeft", false, range, lin, "linear")?.[1]).toBeCloseTo(79.5, 5);
    expect(keyHandle("max", "ArrowUp", true, range, lin, "linear")?.[1]).toBe(85);
    expect(keyHandle("min", "ArrowDown", true, range, lin, "linear")?.[0]).toBe(15);
    expect(keyHandle("min", "PageUp", false, range, lin, "linear")?.[0]).toBe(
      20 + (KEY_STEP_LARGE / 1000) * 100,
    );
    expect(keyHandle("min", "PageDown", false, range, lin, "linear")?.[0]).toBe(15);
  });
  it("Home and End go to the farthest allowed value", () => {
    expect(keyHandle("min", "Home", false, range, lin, "linear")).toEqual([0, 80]);
    expect(keyHandle("max", "End", false, range, lin, "linear")).toEqual([20, 100]);
    expect(keyHandle("max", "Home", false, range, lin, "linear")?.[1]).toBeCloseTo(20.1, 5);
    expect(keyHandle("min", "End", false, range, lin, "linear")?.[0]).toBeCloseTo(79.9, 5);
  });
  it("steps in log space on a log scale", () => {
    const r = keyHandle("max", "ArrowRight", true, [0.1, 10], log, "log");
    expect(r?.[1]).toBeCloseTo(10 ** (1 + 0.05 * 4), 0);
  });
  it("ignores other keys", () => {
    expect(keyHandle("min", "Tab", false, range, lin, "linear")).toBeNull();
    expect(keyHandle("min", "Escape", false, range, lin, "linear")).toBeNull();
  });
  it("cannot push a handle past its partner", () => {
    const r = keyHandle("min", "ArrowRight", true, [78, 80], lin, "linear");
    expect(r?.[0]).toBeLessThan(80);
  });
});

describe("nearestHandle", () => {
  it("picks the closer handle, and the one with room on a tie", () => {
    expect(nearestHandle(100, [25, 75], lin, "linear")).toBe("min");
    expect(nearestHandle(900, [25, 75], lin, "linear")).toBe("max");
    expect(nearestHandle(500, [25, 75], lin, "linear")).toBe("max");
    expect(nearestHandle(10, [50, 50.1], lin, "linear")).toBe("min");
  });
});

describe("aria and text", () => {
  it("each handle spans from its bound to the other handle", () => {
    const lo = handleAria("min", [271, 310], { min: 260, max: 320 }, "linear", "Kelvin");
    expect(lo).toMatchObject({ label: "Minimum", min: 260, max: 310, now: 271, text: "271 K" });
    const hi = handleAria("max", [271, 310], { min: 260, max: 320 }, "linear", "Kelvin");
    expect(hi).toMatchObject({ label: "Maximum", min: 271, max: 320, now: 310, text: "310 K" });
  });
  it("valueText has no trailing space without units", () => {
    expect(valueText(0.5, undefined)).toBe("0.5");
    expect(valueText(0.5, "m s^-1")).toBe("0.5 m s⁻¹");
  });
  it("trackRange is the bounds, with the log floor", () => {
    expect(trackRange(lin, "linear")).toEqual([0, 100]);
    const r = trackRange({ min: 0, max: 100 }, "log");
    expect(r[0]).toBeGreaterThan(0);
    expect(r[1]).toBeCloseTo(100);
  });
});

describe("debounce", () => {
  it("runs once, after the last call, with its arguments", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const d = debounce(fn, COMMIT_DELAY_MS);
    d(1);
    d(2);
    vi.advanceTimersByTime(COMMIT_DELAY_MS - 1);
    d(3);
    vi.advanceTimersByTime(COMMIT_DELAY_MS - 1);
    expect(fn).not.toHaveBeenCalled();
    expect(d.pending()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(3);
    expect(d.pending()).toBe(false);
    vi.useRealTimers();
  });
  it("flush runs a waiting call now, and cancel drops it", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const d = debounce(fn, 300);
    d("a");
    d.flush();
    expect(fn).toHaveBeenCalledWith("a");
    d.flush();
    expect(fn).toHaveBeenCalledTimes(1);
    d("b");
    d.cancel();
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe("handleAria in a converted temperature unit", () => {
  it("says every value in the shown unit", () => {
    const view = tempView({ units: "Kelvin" }, "C");
    expect(
      handleAria("max", [273.15, 303.15], { min: 263.15, max: 313.15 }, "linear", "Kelvin", view),
    ).toEqual({
      label: "Maximum",
      min: 0,
      max: 40,
      now: 30,
      text: "30 °C",
    });
  });
});
