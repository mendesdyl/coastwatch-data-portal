import { describe, expect, it } from "vitest";
import { currentPageIndex, pageCount, popupPages, stepForKey, VALUES_KEY } from "./popupPages";

const sec = (uid: string, order: number, keys: string[]) => ({
  uid,
  order,
  title: uid.toUpperCase(),
  cards: keys.map((key) => ({ key })),
});
const k = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };

describe("popupPages", () => {
  it("orders feature pages by layer draw order then hit order, with Values last", () => {
    const pages = popupPages(2, [sec("b", 3, ["x"]), sec("a", 1, ["p", "q"])]);
    expect(pages.map((p) => p.key)).toEqual(["a\u0000p", "a\u0000q", "b\u0000x", VALUES_KEY]);
    expect(pages[0]).toMatchObject({ kind: "feature", uid: "a", cardKey: "p", layerTitle: "A" });
  });
  it("has no Values page without gridded rows", () => {
    expect(popupPages(0, [sec("a", 0, ["p"])]).map((p) => p.kind)).toEqual(["feature"]);
    expect(popupPages(1, [])).toEqual([{ kind: "values", key: VALUES_KEY }]);
  });
  it("keeps repeated card keys apart", () => {
    const keys = popupPages(0, [sec("a", 0, ["0", "0", "0"])]).map((p) => p.key);
    expect(new Set(keys).size).toBe(3);
  });
  it("skips layers with no cards yet (still loading)", () => {
    expect(popupPages(0, [sec("a", 0, [])])).toEqual([]);
  });
});

describe("currentPageIndex", () => {
  const pages = [{ key: "a" }, { key: "b" }, { key: "c" }];
  it("follows the key when pages are added before it", () => {
    expect(currentPageIndex([{ key: "n" }, ...pages], "b", 1)).toBe(2);
  });
  it("starts at the first page with no key", () => {
    expect(currentPageIndex(pages, null, 0)).toBe(0);
  });
  it("falls back to the old index, limited to the list, when the key is gone", () => {
    expect(currentPageIndex(pages, "zz", 2)).toBe(2);
    expect(currentPageIndex(pages.slice(0, 2), "zz", 2)).toBe(1);
  });
  it("is -1 for no pages", () => {
    expect(currentPageIndex([], "a", 0)).toBe(-1);
  });
});

describe("pageCount and stepForKey", () => {
  it("counts from one", () => expect(pageCount(1, 5)).toBe("2 of 5"));
  it("maps arrows, ignoring modifiers and typing", () => {
    expect(stepForKey({ key: "ArrowRight", ...k }, false)).toBe(1);
    expect(stepForKey({ key: "ArrowLeft", ...k }, false)).toBe(-1);
    expect(stepForKey({ key: "ArrowLeft", ...k, altKey: true }, false)).toBe(0);
    expect(stepForKey({ key: "ArrowRight", ...k }, true)).toBe(0);
    expect(stepForKey({ key: "a", ...k }, false)).toBe(0);
  });
});
