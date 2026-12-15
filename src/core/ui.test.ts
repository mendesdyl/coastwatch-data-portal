import { describe, expect, it } from "vitest";
import { resolveUi, themeAttribute } from "./ui";

describe("resolveUi", () => {
  it("defaults to no panel and the system theme", () => {
    expect(resolveUi({})).toEqual({ defaultPanel: null, theme: "system", dateStripDays: 5 });
  });
  it("reads the configured panel and theme", () => {
    expect(resolveUi({ ui: { defaultPanel: "layers", theme: "light" } })).toEqual({
      defaultPanel: "layers",
      theme: "light",
      dateStripDays: 5,
    });
  });
  it("reads ui.dateStrip.days: odd, 3 to 15, default 5", () => {
    const days = (n: unknown) => resolveUi({ ui: { dateStrip: { days: n as number } } }).dateStripDays;
    expect(resolveUi({ ui: { dateStrip: {} } }).dateStripDays).toBe(5);
    expect(days(7)).toBe(7);
    expect(days(3)).toBe(3);
    expect(days(1)).toBe(3);
    expect(days(6)).toBe(5);
    expect(days(99)).toBe(15);
    expect(days("x")).toBe(5);
    expect(days(Number.NaN)).toBe(5);
  });
  it("ignores an unknown theme", () => {
    expect(resolveUi({ ui: { theme: "sepia" as never } }).theme).toBe("system");
  });
});

describe("themeAttribute", () => {
  it("leaves the attribute off for system and forces dark or light", () => {
    expect(themeAttribute("system")).toBeNull();
    expect(themeAttribute("dark")).toBe("dark");
    expect(themeAttribute("light")).toBe("light");
  });
});
