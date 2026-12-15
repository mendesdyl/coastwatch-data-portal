import { describe, expect, it } from "vitest";
import { DEFAULT_WINDOW, resolveUi, resolveWindow, themeAttribute } from "./ui";

describe("resolveUi", () => {
  it("defaults to no panel and the system theme", () => {
    expect(resolveUi({})).toEqual({ defaultPanel: null, theme: "system", dateStripDays: 5, windows: {} });
  });
  it("reads the configured panel and theme", () => {
    expect(resolveUi({ ui: { defaultPanel: "layers", theme: "light" } })).toEqual({
      defaultPanel: "layers",
      theme: "light",
      dateStripDays: 5,
      windows: {},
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

describe("resolveWindow", () => {
  it("falls back to the defaults for an unknown id or no ui block", () => {
    expect(resolveWindow({}, "x")).toEqual(DEFAULT_WINDOW);
    expect(resolveWindow({ ui: { windows: {} } }, "x")).toEqual(DEFAULT_WINDOW);
  });
  it("reads a configured window and fills the rest from the defaults", () => {
    const app = {
      ui: {
        windows: {
          timeseries: {
            width: 600,
            height: 500,
            minWidth: 300,
            phoneHeight: "70vh",
            anchor: "center" as const,
          },
        },
      },
    };
    expect(resolveWindow(app, "timeseries")).toEqual({
      ...DEFAULT_WINDOW,
      width: 600,
      height: 500,
      minWidth: 300,
      phoneHeight: "70vh",
      anchor: "center",
    });
    expect(resolveWindow(app, "other")).toEqual(DEFAULT_WINDOW);
  });
  it("rejects bad values and keeps min sizes within the size", () => {
    const w = resolveWindow(
      {
        ui: {
          windows: {
            a: {
              width: -4,
              height: "x" as never,
              minWidth: 900,
              phoneHeight: "tall",
              anchor: "up" as never,
              x: 12.4,
            },
          },
        },
      },
      "a",
    );
    expect(w.height).toBe(DEFAULT_WINDOW.height);
    expect(w.minWidth).toBe(900);
    expect(w.width).toBe(900);
    expect(w.phoneHeight).toBe("60vh");
    expect(w.anchor).toBe("right");
    expect(w.x).toBe(12);
    expect(w.y).toBeNull();
  });
  it("resolveUi lists every configured window", () => {
    const ui = resolveUi({ ui: { windows: { l2results: { width: 700 } } } });
    expect(ui.windows.l2results?.width).toBe(700);
  });
});
