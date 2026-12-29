import { describe, expect, it } from "vitest";
import { tempView } from "../../core/temperature";
import { fieldText, readField, shownValue } from "./tempText";

const kelvin = { units: "Kelvin" };
const inC = tempView(kelvin, "C");
const inF = tempView(kelvin, "F");
const anomaly = tempView({ units: "degrees Celsius", temperature: "difference" }, "F");

describe("shownValue / fieldText", () => {
  it("leaves unconverted numbers alone", () => {
    expect(shownValue(271.123456, null)).toBe(271.123456);
    expect(shownValue(271.123456, tempView(kelvin, "K"))).toBe(271.123456);
    expect(fieldText(271.123456, null)).toBe("271.123");
  });
  it("converts with at most two decimals", () => {
    expect(fieldText(271, inC)).toBe("-2.15");
    expect(fieldText(303.1, inC)).toBe("29.95");
    expect(fieldText(310, inF)).toBe("98.33");
    expect(fieldText(273.1499999, inC)).toBe("0");
  });
  it("converts a difference without the offset", () => {
    expect(fieldText(-5, anomaly)).toBe("-9");
    expect(fieldText(5, anomaly)).toBe("9");
  });
});

describe("readField", () => {
  it("converts typed values back to the layer's unit", () => {
    expect(readField("0", [], inC)).toBe(273.15);
    expect(readField("30", [], inC)).toBe(303.15);
    expect(readField("9", [], anomaly)).toBe(5);
    expect(readField("280", [], null)).toBe(280);
  });
  it("keeps the exact native value when the text is what was shown for it", () => {
    expect(readField("98.33", [310], inF)).toBe(310);
    expect(readField(" 98.330 ", [310], inF)).toBe(310);
    expect(readField("271.123", [271.123456], null)).toBe(271.123456);
  });
  it("passes non-numbers through as NaN", () => {
    expect(readField("warm", [271], inC)).toBeNaN();
  });
});
