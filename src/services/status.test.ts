import { describe, expect, it, vi } from "vitest";
import { createStatusBus } from "./status";

describe("status bus", () => {
  it("replaces a layer's previous message", () => {
    const b = createStatusBus();
    b.push({ level: "busy", text: "Loading", uid: "a" });
    b.push({ level: "info", text: "Displayed", uid: "a" });
    expect(b.list().map((e) => e.text)).toEqual(["Displayed"]);
  });
  it("caps entries and notifies", () => {
    const b = createStatusBus(2);
    const fn = vi.fn();
    b.subscribe(fn);
    b.push({ level: "info", text: "1" });
    b.push({ level: "info", text: "2" });
    const id = b.push({ level: "info", text: "3" });
    expect(b.list().map((e) => e.text)).toEqual(["2", "3"]);
    b.clear(id);
    expect(fn).toHaveBeenCalledTimes(4);
  });
  it("clears by layer", () => {
    const b = createStatusBus();
    b.push({ level: "error", text: "x", uid: "a" });
    b.clearFor("a");
    expect(b.list()).toEqual([]);
  });
});
