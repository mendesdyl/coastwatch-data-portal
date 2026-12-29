import { describe, expect, it } from "vitest";
import type { PaletteConfig } from "../../core/types";
import {
  buildPaletteBar,
  colorAt,
  croppedGradientCss,
  formatTick,
  formatUnits,
  formatValue,
  gradientCss,
  linearTicks,
  logTicks,
  paletteColors,
  tickPosition,
  unitFullName,
} from "./paletteBar";
import { tempView } from "../../core/temperature";

const pal = (extra: Partial<PaletteConfig> = {}): PaletteConfig => ({
  id: "p",
  title: "P",
  swatch: ["#000000", "#ffffff"],
  ...extra,
});

describe("paletteColors", () => {
  it("prefers sampled stops over the swatch", () => {
    expect(paletteColors(pal({ stops: ["#111111", "#222222", "#333333"] }))).toEqual([
      "#111111",
      "#222222",
      "#333333",
    ]);
  });
  it("falls back to the swatch, and to nothing for an unknown palette", () => {
    expect(paletteColors(pal())).toEqual(["#000000", "#ffffff"]);
    expect(paletteColors(undefined)).toEqual([]);
  });
});

describe("colorAt / gradientCss", () => {
  it("interpolates between stops", () => {
    expect(colorAt(["#000000", "#ffffff"], 0.5)).toBe("#808080");
    expect(colorAt(["#ff0000", "#00ff00", "#0000ff"], 0.5)).toBe("#00ff00");
    expect(colorAt(["#ff0000", "#0000ff"], 2)).toBe("#0000ff");
  });
  it("is a smooth gradient with many or unknown bands", () => {
    expect(gradientCss(["#000000", "#ffffff"])).toBe("linear-gradient(90deg, #000000, #ffffff)");
    expect(gradientCss(["#000000", "#ffffff"], 250)).toBe("linear-gradient(90deg, #000000, #ffffff)");
  });
  it("draws hard-edged bands for a small band count", () => {
    const g = gradientCss(["#000000", "#ffffff"], 2);
    expect(g).toBe(
      "linear-gradient(90deg, #404040 0.000%, #404040 50.000%, #bfbfbf 50.000%, #bfbfbf 100.000%)",
    );
  });
  it("copes with a one-colour palette and with none", () => {
    expect(gradientCss(["#cc0000"])).toBe("linear-gradient(90deg, #cc0000, #cc0000)");
    expect(gradientCss([])).toBe("none");
  });
});

describe("linearTicks", () => {
  it("picks round numbers inside the range", () => {
    expect(linearTicks(0, 32)).toEqual([0, 10, 20, 30]);
    expect(linearTicks(271, 310)).toEqual([280, 290, 300, 310]);
    expect(linearTicks(0, 1)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(linearTicks(-2, 2)).toEqual([-2, -1, 0, 1, 2]);
  });
  it("is empty for an empty or reversed range", () => {
    expect(linearTicks(5, 5)).toEqual([]);
    expect(linearTicks(5, 1)).toEqual([]);
  });
  it("has no float noise", () => {
    expect(linearTicks(0, 0.3)).toEqual([0, 0.1, 0.2, 0.3]);
  });
});

describe("logTicks", () => {
  it("uses decades when there are several", () => {
    expect(logTicks(0.01, 10)).toEqual([0.01, 0.1, 1, 10]);
  });
  it("adds 2 and 5 for a narrow span", () => {
    expect(logTicks(0.3, 3)).toEqual([0.5, 1, 2]);
  });
  it("needs a positive minimum", () => {
    expect(logTicks(0, 10)).toEqual([]);
  });
});

describe("tickPosition", () => {
  it("maps linear and log values to 0..1", () => {
    expect(tickPosition(15, 10, 20, "linear")).toBe(0.5);
    expect(tickPosition(1, 0.01, 100, "log")).toBeCloseTo(0.5);
    expect(tickPosition(99, 10, 20, "linear")).toBe(1);
  });
  it("treats a log scale with a non-positive minimum as linear", () => {
    expect(tickPosition(5, 0, 10, "log")).toBe(0.5);
  });
});

describe("formatting", () => {
  it("formats range ends", () => {
    expect(formatValue(271)).toBe("271");
    expect(formatValue(0.5)).toBe("0.5");
    expect(formatValue(32.123456)).toBe("32.12");
    expect(formatValue(0)).toBe("0");
    expect(formatValue(0.0001)).toBe("1e-4");
    expect(formatValue(2500000)).toBe("2.5e6");
  });
  it("formats ticks with the digits the step needs", () => {
    expect(formatTick(280, 10)).toBe("280");
    expect(formatTick(0.25, 0.25)).toBe("0.25");
    expect(formatTick(0.5, 0.25)).toBe("0.5");
    expect(formatTick(0.1, 0.1)).toBe("0.1");
    expect(formatTick(2.5, 2.5)).toBe("2.5");
  });
  it("shortens units", () => {
    expect(formatUnits("Kelvin")).toBe("K");
    expect(formatUnits("degrees Celsius")).toBe("°C");
    expect(formatUnits("deg C")).toBe("°C");
    expect(formatUnits("meters")).toBe("m");
    expect(formatUnits("m^-1")).toBe("m⁻¹");
    expect(formatUnits("m-1")).toBe("m⁻¹");
    expect(formatUnits("W m^-2 um^-1 sr^-1")).toBe("W m⁻² µm⁻¹ sr⁻¹");
    expect(formatUnits("mg/l")).toBe("mg/l");
    expect(formatUnits("")).toBe("");
    expect(formatUnits(undefined)).toBe("");
  });
});

describe("buildPaletteBar", () => {
  const p = pal({ stops: ["#00008f", "#97ff67", "#8c0000"] });
  it("labels the ends, keeps interior ticks clear of them and names the bar", () => {
    const m = buildPaletteBar({ palette: p, range: [0, 32], scale: "linear", units: "degrees Celsius" });
    expect(m?.minLabel).toBe("0");
    expect(m?.maxLabel).toBe("32");
    expect(m?.units).toBe("°C");
    expect(m?.ticks.map((t) => t.label)).toEqual(["10", "20"]);
    expect(m?.ariaLabel).toBe("Palette: 0 to 32 °C");
  });
  it("follows a log scale", () => {
    const m = buildPaletteBar({ palette: p, range: [0.01, 10], scale: "log", units: "mg/l" });
    expect(m?.ticks.map((t) => t.label)).toEqual(["0.1", "1"]);
    expect(m?.ticks[0]?.pos).toBeCloseTo(1 / 3);
    expect(m?.ariaLabel).toBe("Palette: 0.01 to 10 mg/l, logarithmic scale");
  });
  it("uses colour bands when the layer sets few", () => {
    expect(buildPaletteBar({ palette: p, range: [0, 1], scale: "linear", bands: 3 })?.gradient).toContain(
      "33.333%",
    );
  });
  it("is null for an unknown palette or an empty range", () => {
    expect(buildPaletteBar({ palette: undefined, range: [0, 1], scale: "linear" })).toBeNull();
    expect(buildPaletteBar({ palette: p, range: [1, 1], scale: "linear" })).toBeNull();
  });
});

describe("unitFullName", () => {
  const glossary = {
    units: { Kelvin: { name: "kelvin" }, m: { name: "meters" }, Probability: { name: "probability" } },
  };
  it("finds the name by the raw units string", () => {
    expect(unitFullName(glossary, "Kelvin")).toBe("kelvin");
    expect(unitFullName(glossary, " m ")).toBe("meters");
  });
  it("is undefined when missing, empty or without a glossary", () => {
    expect(unitFullName(glossary, "furlongs")).toBeUndefined();
    expect(unitFullName(glossary, "")).toBeUndefined();
    expect(unitFullName(glossary, undefined)).toBeUndefined();
    expect(unitFullName(undefined, "m")).toBeUndefined();
  });
  it("is undefined when the short text already is the full name", () => {
    expect(unitFullName(glossary, "Probability")).toBeUndefined();
  });
  it("puts the full name in the palette bar's accessible name", () => {
    const bar = buildPaletteBar({
      palette: { id: "p", title: "P", swatch: ["#000000", "#ffffff"] },
      range: [271, 310],
      scale: "linear",
      units: "Kelvin",
      glossary,
    });
    expect(bar?.ariaLabel).toBe("Palette: 271 to 310 kelvin");
    expect(bar?.units).toBe("K");
    expect(bar?.unitsName).toBe("kelvin");
  });
});

describe("cropped bar", () => {
  const palette = { id: "p", title: "P", swatch: ["#000000", "#ffffff"] } as never;
  it("labels the crop bounds and samples colours from the full scale", () => {
    const m = buildPaletteBar({ palette, range: [0, 100], crop: [50, 100], scale: "linear" })!;
    expect(m.minLabel).toBe("50");
    expect(m.maxLabel).toBe("100");
    expect(m.gradient).toContain("#818181"); // first sample is just above mid grey, never black
    expect(m.gradient).not.toContain("#000000");
    expect(m.ariaLabel).toContain("cropped");
  });
  it("log: the window's colours come from the log fraction", () => {
    // range 1..100, crop 1..10: the upper bound of the window is the middle of the palette.
    const g = croppedGradientCss(["#000000", "#ffffff"], [1, 10], [1, 100], "log");
    const last = /#[0-9a-f]{6}(?= 100\.000%)/.exec(g)![0];
    expect(parseInt(last.slice(1, 3), 16)).toBeLessThan(0x80);
    const linear = croppedGradientCss(["#000000", "#ffffff"], [1, 10], [1, 100], "linear");
    const lastLin = /#[0-9a-f]{6}(?= 100\.000%)/.exec(linear)![0];
    expect(parseInt(lastLin.slice(1, 3), 16)).toBeLessThan(0x20);
  });
  it("ignores a crop that is not inside the range", () => {
    const m = buildPaletteBar({ palette, range: [0, 100], crop: [50, 150], scale: "linear" })!;
    expect(m.maxLabel).toBe("100");
    expect(m.minLabel).toBe("0");
  });
});

describe("buildPaletteBar in a converted temperature unit", () => {
  const palette = { id: "p", title: "P", swatch: ["#000000", "#ffffff"] };
  const view = tempView({ units: "Kelvin" }, "C");
  const base = { palette, range: [271, 310] as [number, number], units: "Kelvin" };

  it("puts linear ticks on round numbers of the shown unit", () => {
    const m = buildPaletteBar({ ...base, scale: "linear", view })!;
    expect([m.minLabel, m.maxLabel, m.units]).toEqual(["-2.15", "36.85", "°C"]);
    expect(m.ticks.map((t) => t.label)).toEqual(["10", "20", "30"]);
    expect(m.ticks[0]!.pos).toBeCloseTo((10 + 2.15) / 39, 6);
    expect(m.ariaLabel).toBe("Palette: -2.15 to 36.85 °C");
  });
  it("keeps log tick positions in the layer's unit and converts only the labels", () => {
    const range: [number, number] = [1, 1000];
    const native = buildPaletteBar({ ...base, range, scale: "log" })!;
    const shown = buildPaletteBar({ ...base, range, scale: "log", view })!;
    expect(shown.ticks.map((t) => t.pos)).toEqual(native.ticks.map((t) => t.pos));
    expect(shown.ticks.map((t) => t.label)).toEqual(["-263.1", "-173.2"]);
  });
  it("draws the same colours, and nothing different when the unit is the layer's own", () => {
    const own = buildPaletteBar({ ...base, scale: "linear" })!;
    expect(buildPaletteBar({ ...base, scale: "linear", view: tempView({ units: "Kelvin" }, null) })).toEqual(
      own,
    );
    expect(buildPaletteBar({ ...base, scale: "linear", view })!.gradient).toBe(own.gradient);
  });
});
