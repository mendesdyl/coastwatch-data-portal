import { describe, expect, it } from "vitest";
import { dataTypeName, versionTag } from "./versionTag";

describe("versionTag", () => {
  it("shows the parts the provider states", () => {
    expect(versionTag({ version: "2.8", dataType: "NRT" })).toEqual({
      text: "v2.8 NRT",
      label: "Version 2.8, near real-time data",
    });
    expect(versionTag({ version: "3.1" })).toEqual({ text: "v3.1", label: "Version 3.1" });
    expect(versionTag({ dataType: "STD" })).toEqual({
      text: "STD",
      label: "Standard (science quality) data",
    });
    expect(versionTag({ dataType: "NRT" })?.label).toBe("Near real-time data");
  });

  it("is null when neither is known", () => {
    expect(versionTag({})).toBeNull();
  });

  it("names the data type", () => {
    expect(dataTypeName("NRT")).toBe("Near real-time");
  });
});
