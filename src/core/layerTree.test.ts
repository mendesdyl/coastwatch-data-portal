import { describe, expect, it } from "vitest";
import { ancestorsOf } from "./layerTree";
import type { LayerTreeNode } from "./types";

const tree: LayerTreeNode[] = [
  {
    id: "global",
    title: "Global",
    children: [
      { id: "sst", title: "SST", layers: ["a", "b"] },
      { id: "chl", title: "Chl", children: [{ id: "deep", title: "Deep", layers: ["c"] }] },
    ],
  },
  { id: "other", title: "Other", layers: ["d"] },
];

describe("ancestorsOf", () => {
  it("includes the group that directly holds the layer and its parents", () => {
    expect(ancestorsOf(tree, new Set(["a"]))).toEqual(new Set(["global", "sst"]));
  });
  it("follows deep nesting", () => {
    expect(ancestorsOf(tree, new Set(["c"]))).toEqual(new Set(["global", "chl", "deep"]));
  });
  it("unions several layers", () => {
    expect(ancestorsOf(tree, new Set(["b", "d"]))).toEqual(new Set(["global", "sst", "other"]));
  });
  it("ignores missing ids", () => {
    expect(ancestorsOf(tree, new Set(["zzz"])).size).toBe(0);
  });
  it("returns nothing for empty input", () => {
    expect(ancestorsOf(tree, new Set()).size).toBe(0);
    expect(ancestorsOf([], new Set(["a"])).size).toBe(0);
  });
});
