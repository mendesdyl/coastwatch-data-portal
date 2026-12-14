import { describe, expect, it } from "vitest";
import { resolveUi, themeAttribute } from "./ui";

describe("resolveUi", () => {
  it("defaults to no panel and the system theme", () => {
    expect(resolveUi({})).toEqual({ defaultPanel: null, theme: "system" });
  });
  it("reads the configured panel and theme", () => {
    expect(resolveUi({ ui: { defaultPanel: "layers", theme: "light" } })).toEqual({
      defaultPanel: "layers",
      theme: "light",
    });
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
