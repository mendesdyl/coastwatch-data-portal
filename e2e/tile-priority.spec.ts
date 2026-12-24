import { expect, test, type Page, type Request } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openApp, waitForRender } from "./helpers";

// A slow THREDDS host: tiles in view must not wait behind requests for tiles no longer in view.
const tile = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));
const DELAY = 3000;

/** Tile zoom of a WMS GetMap request, from the width of its BBOX. */
const zoomOf = (url: string) => {
  const [x0, , x1] = new URL(url).searchParams.get("BBOX")!.split(",").map(Number);
  return Math.round(Math.log2(40075016.68557849 / (x1! - x0!)));
};
const isTile = (r: Request) => r.url().includes("/thredds/wms/") && r.url().includes("GetMap");

const view = (page: Page, zoom: number, duration = 0) =>
  page.evaluate(
    ([z, ms]) => {
      const { map } = (window as unknown as { __cw: { map: { map: import("ol/Map").default } } }).__cw.map;
      if (ms) map.getView().animate({ zoom: z, duration: ms });
      else map.getView().setZoom(z!);
    },
    [zoom, duration],
  );

/** States of the data layer's tiles that the last frame drew (2 = loaded). */
const drawn = (page: Page) =>
  page.evaluate(() => {
    const { dataGroup } = (
      window as unknown as { __cw: { map: { dataGroup: import("ol/layer/Group").default } } }
    ).__cw.map;
    const layer = dataGroup
      .getLayers()
      .getArray()
      .find((l) => l.getVisible()) as unknown as {
      getRenderer(): { renderedTiles: { getState(): number; tileCoord: number[] }[] };
    };
    return layer.getRenderer().renderedTiles.map((t) => ({ state: t.getState(), z: t.tileCoord[0]! }));
  });

test("zooming drops the old zoom's requests so the new view loads first", async ({ page }) => {
  await openApp(page, "?v=-68,23,3&l=sla&d=2026-12-09");
  const sent: { url: string; at: number }[] = [];
  const aborted: string[] = [];
  page.on("request", (r) => void (isTile(r) && sent.push({ url: r.url(), at: Date.now() })));
  page.on("requestfailed", (r) => void (isTile(r) && aborted.push(r.url())));
  await page.route("**/coastwatch.noaa.gov/thredds/wms/**", async (route) => {
    await new Promise((r) => setTimeout(r, DELAY));
    // The page may have given up on this request by now.
    await route.fulfill({ status: 200, contentType: "image/png", body: tile }).catch(() => {});
  });
  const at = (z: number) => sent.filter((s) => zoomOf(s.url) === z);

  await view(page, 5);
  await expect.poll(() => at(5).length).toBeGreaterThan(0);
  await page.waitForTimeout(200);
  // app.json caps this host at 6 requests at once.
  expect(at(5)).toHaveLength(6);

  const zoomed = Date.now();
  await view(page, 7, 300);
  await expect.poll(() => at(7).length).toBeGreaterThan(0);
  // Well before the slow host would have answered the old requests.
  expect(at(7)[0]!.at - zoomed).toBeLessThan(DELAY / 2);
  await expect.poll(() => aborted.filter((u) => zoomOf(u) === 5).length).toBe(6);
  expect(at(6), "no requests for the zoom level passed through").toEqual([]);

  await waitForRender(page);
  const tiles = await drawn(page);
  expect(tiles.length).toBeGreaterThan(0);
  expect(tiles.filter((t) => t.state !== 2 || t.z !== 7)).toEqual([]);
  expect(aborted.filter((u) => zoomOf(u) === 7)).toEqual([]);

  // Back again: the cancelled tiles are requested anew and drawn.
  const before = at(5).length;
  await view(page, 5);
  await expect.poll(() => at(5).length).toBeGreaterThan(before);
  await waitForRender(page);
  const back = await drawn(page);
  expect(back.length).toBeGreaterThan(0);
  expect(back.filter((t) => t.state !== 2 || t.z !== 5)).toEqual([]);

  await expect(page.locator("cw-nodata-notice .notice")).toHaveCount(0);
  await expect(page.locator("cw-status")).not.toContainText("No data");
});
