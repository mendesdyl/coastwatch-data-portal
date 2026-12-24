// Copernicus Marine's licence asks for a record of the products used and a credit with each DOI. This
// keeps DATA-LICENSES.md and the layer config in step, so a new product can't slip in unrecorded.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const doc = read("DATA-LICENSES.md");
const layers = readdirSync(new URL("../public/config/layers", import.meta.url))
  .filter((f) => f.endsWith(".json"))
  .flatMap((f) => JSON.parse(read(`public/config/layers/${f}`)).layers);
const cmems = layers
  .flatMap((l) => [l, ...(l.fallbacks ?? [])])
  .filter((x) => x.source.type === "cmems-wmts");
const listed = new Map(
  [...doc.matchAll(/^\| \[([A-Z0-9_]+)\]\(.*\| \[(10\.\d+\/[^\]]+)\]\(https:\/\/doi\.org\/\2\) \|$/gm)].map(
    (m) => [m[1], m[2]],
  ),
);

describe("DATA-LICENSES.md", () => {
  it("lists Copernicus products with a DOI each", () => {
    expect(listed.size).toBeGreaterThan(0);
    expect(new Set(listed.values()).size).toBe(listed.size);
  });
  it("records every Copernicus product a layer uses, and the credit names the same DOI", () => {
    for (const x of cmems) {
      const product = x.source.layer.split("/")[0];
      expect(listed.has(product), `${product} is missing from DATA-LICENSES.md`).toBe(true);
      expect(x.attribution).toContain("E.U. Copernicus Marine Service Information");
      expect(x.attribution).toContain(`https://doi.org/${listed.get(product)}`);
    }
  });
  it("lists no Copernicus product that no layer uses", () => {
    const used = new Set(cmems.map((x) => x.source.layer.split("/")[0]));
    expect([...listed.keys()].filter((p) => !used.has(p))).toEqual([]);
  });
  it("is what NOTICE, README and the Help links point to", () => {
    expect(read("NOTICE")).toContain("DATA-LICENSES.md");
    expect(read("README.md")).toContain("DATA-LICENSES.md");
    const links = JSON.parse(read("public/config/app.json")).links.map((l) => l.url);
    expect(links.some((u) => u.endsWith("/DATA-LICENSES.md"))).toBe(true);
  });
});
