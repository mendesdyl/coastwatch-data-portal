import { describe, expect, it } from "vitest";
import { railCue, railNudge, railPage } from "./railScroll";

describe("railCue", () => {
  it("shows no cue when everything fits", () => {
    expect(railCue(0, 248, 248)).toEqual({ start: false, end: false });
  });
  it("cues the end at the start of an overflowing rail", () => {
    expect(railCue(0, 248, 368)).toEqual({ start: false, end: true });
  });
  it("cues both ends in the middle", () => {
    expect(railCue(60, 248, 368)).toEqual({ start: true, end: true });
  });
  it("cues only the start at the far end, within a pixel of rounding", () => {
    expect(railCue(120, 248, 368)).toEqual({ start: true, end: false });
    expect(railCue(119.4, 248, 368)).toEqual({ start: true, end: false });
  });
  it("treats right-to-left (negative) offsets the same way", () => {
    expect(railCue(-120, 248, 368)).toEqual({ start: true, end: false });
  });
});

describe("railPage", () => {
  it("scrolls three quarters of the width, at least 1", () => {
    expect(railPage(248)).toBe(186);
    expect(railPage(0)).toBe(1);
  });
});

describe("railNudge", () => {
  const rail = { left: 6, right: 328 };
  it("does nothing for a button in the open part", () => {
    expect(railNudge({ left: 13, right: 49 }, rail, { start: false, end: true }, 32)).toBe(0);
  });
  it("scrolls on when the button sits under the end chevron", () => {
    expect(railNudge({ left: 293, right: 329 }, rail, { start: false, end: true }, 32)).toBe(33);
  });
  it("scrolls back when the button sits under the start chevron", () => {
    expect(railNudge({ left: 10, right: 46 }, rail, { start: true, end: false }, 32)).toBe(-28);
  });
  it("ignores an end that shows no chevron", () => {
    expect(railNudge({ left: 285, right: 321 }, rail, { start: true, end: false }, 32)).toBe(0);
  });
});
