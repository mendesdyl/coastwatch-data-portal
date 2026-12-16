import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const png = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));
const CORS = { "access-control-allow-origin": "*" };
const KML = (n: number) =>
  `<kml xmlns="http://www.opengis.net/kml/2.2"><Document>${Array.from(
    { length: n },
    (_, i) =>
      `<Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>-70,${30 + i} -65,${30 + i} -65,${31 + i} -70,${30 + i}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`,
  ).join("")}</Document></kml>`;

const features = (page: Page) =>
  page.evaluate(() => {
    const { map } = (window as unknown as { __cw: { map: { map: import("ol/Map").default } } }).__cw.map;
    let n = 0;
    map.getAllLayers().forEach((l) => {
      const s = (l as unknown as { getSource(): { getFeatures?(): unknown[] } }).getSource();
      n += s?.getFeatures?.().length ?? 0;
    });
    return n;
  });

async function mockOverlays(page: Page) {
  const urls: string[] = [];
  await page.route("**/www.star.nesdis.noaa.gov/**", (route) => {
    const url = route.request().url();
    urls.push(url);
    // 20261210 has one granule, 20261209 has three, anything else is missing
    if (url.includes("20261210")) return route.fulfill({ body: KML(1), headers: CORS });
    if (url.includes("20261209")) return route.fulfill({ body: KML(3), headers: CORS });
    return route.fulfill({ status: 404, body: "", headers: CORS });
  });
  return urls;
}

test.describe("L1/L2 KML overlays", () => {
  test("load for the selected date and reload on date change", async ({ page }) => {
    const urls = await mockOverlays(page);
    await openApp(page, "?v=-68,32,4&d=2026-12-10&l=swath-l1n20viirs");
    await expect.poll(() => features(page)).toBe(1);
    expect(urls.at(-1)).toContain("viirs/KML/20261210_N20.kml");

    await page.getByRole("button", { name: "Previous date" }).click();
    await expect.poll(() => features(page)).toBe(3);
    expect(urls.at(-1)).toContain("20261209_N20.kml");

    await page.getByRole("button", { name: "Previous date" }).click();
    await expect.poll(() => features(page)).toBe(0);
    await expect(page.locator("cw-nodata-notice")).toContainText("has no data for 8 Dec 2026.");
  });
});

test.describe("reference layers", () => {
  test("a dynamic ArcGIS reference layer requests export images", async ({ page }) => {
    const urls: string[] = [];
    await page.route("**/gis.ngdc.noaa.gov/arcgis/rest/services/graticule/MapServer/export*", (route) => {
      urls.push(route.request().url());
      return route.fulfill({ body: png, contentType: "image/png", headers: CORS });
    });
    await openApp(page, "?v=-68,32,3&d=2026-12-10&l=ref-graticules");
    await expect.poll(() => urls.length).toBeGreaterThan(0);
    const q = new URL(urls[0]!).searchParams;
    expect(q.get("f")).toBe("image");
    expect(q.get("TRANSPARENT")).toBe("true");
    await expect(page.locator("body")).not.toContainText("no renderer");
  });

  test("a static KMZ reference layer loads once and ignores the date", async ({ page }) => {
    const urls: string[] = [];
    await page.route("**/www.star.nesdis.noaa.gov/**", (route) => {
      urls.push(route.request().url());
      return route.fulfill({ body: KML(2), headers: CORS });
    });
    await openApp(page, "?v=-68,32,4&d=2026-12-10&l=ref-moby");
    await expect.poll(() => features(page)).toBe(2);
    await page.getByRole("button", { name: "Previous date" }).click();
    await page.waitForTimeout(300);
    expect(urls.filter((u) => u.includes("moby.kml"))).toHaveLength(1);
  });
});

test.describe("snapshot-backed layers", () => {
  test("say 'unavailable' in the status bar when a linked layer's snapshot is missing", async ({ page }) => {
    await page.route("**/snapshots/**", (route) => route.fulfill({ status: 404, body: "" }));
    await openApp(page, "?v=-68,32,4&d=2026-12-10&l=ref-ndbc");
    await expect(page.getByRole("status")).toContainText("unavailable");
    expect(await features(page)).toBe(0);
  });

  test("are disabled in the layer list, with the reason", async ({ page }) => {
    // Availability comes from snapshots/index.json: an index that lists no snapshot file.
    await page.route("**/snapshots/**", (route) => route.fulfill({ status: 404, body: "" }));
    await page.route("**/snapshots/index.json", (route) =>
      route.fulfill({ json: { generated: "2026-12-10T00:00:00Z", files: {} } }),
    );
    await openApp(page, "?v=-68,32,4&d=2026-12-10&l=sla");
    const rail = page.getByRole("button", { name: "Layers", exact: true });
    if ((await rail.getAttribute("aria-expanded")) !== "true") await rail.click();
    const panel = page.locator("cw-layers-panel");
    await panel.getByRole("searchbox").fill("NDBC buoy");
    const box = panel.getByRole("button", { name: /^Show NDBC buoy.* on map$/ });
    await expect(box).toBeDisabled();
    await expect(panel.getByText("unavailable")).toBeVisible();
  });

  test("render when the snapshot exists", async ({ page }) => {
    await page.route("**/snapshots/ndbc-buoys.geojson", (route) =>
      route.fulfill({
        body: JSON.stringify({
          type: "FeatureCollection",
          owners: ["Test owner"],
          features: [
            {
              type: "Feature",
              properties: { id: "46108", owner: 0 },
              geometry: { type: "Point", coordinates: [-70, 32] },
            },
          ],
        }),
        contentType: "application/geo+json",
      }),
    );
    await openApp(page, "?v=-68,32,4&d=2026-12-10&l=ref-ndbc");
    await expect.poll(() => features(page)).toBe(1);
  });
});
