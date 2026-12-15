import { describe, expect, it } from "vitest";
import { initialAccordion, syncAccordion, toggleAccordion } from "./legendAccordion";

describe("legend accordion", () => {
  it("opens the most recently added layer by default", () => {
    expect(syncAccordion(initialAccordion, ["a", "b"]).open).toBe("b");
    expect(syncAccordion(initialAccordion, []).open).toBeNull();
  });
  it("opens a newly added layer and closes the previous one", () => {
    const a = syncAccordion(initialAccordion, ["a"]);
    expect(syncAccordion(a, ["a", "b"]).open).toBe("b");
  });
  it("opening one closes the other; clicking the open one closes it", () => {
    let acc = syncAccordion(initialAccordion, ["a", "b"]);
    acc = toggleAccordion(acc, "a");
    expect(acc.open).toBe("a");
    acc = toggleAccordion(acc, "a");
    expect(acc.open).toBeNull();
  });
  it("keeps a user's choice across unrelated updates, including all closed", () => {
    let acc = syncAccordion(initialAccordion, ["a", "b"]);
    acc = toggleAccordion(acc, "b"); // close all
    expect(syncAccordion(acc, ["a", "b"]).open).toBeNull();
    acc = toggleAccordion(acc, "a");
    expect(syncAccordion(acc, ["a", "b"]).open).toBe("a");
  });
  it("falls back to the newest when the open layer is removed", () => {
    let acc = syncAccordion(initialAccordion, ["a", "b", "c"]);
    acc = toggleAccordion(acc, "a");
    expect(syncAccordion(acc, ["b", "c"]).open).toBe("c");
    expect(syncAccordion(acc, []).open).toBeNull();
  });
});
