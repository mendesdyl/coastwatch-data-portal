// Layers whose files moved or were removed and that another server draws: pictures from an ERDDAP without CORS,
// a THREDDS file that holds every date in other units, and a server that knows other palette names.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { mockCoverage, mockThredds, openApp, mockJsonp } from "./helpers";

const png = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));

/** Answer `url` with a picture and no CORS header, like these servers; returns the requests (live array). */
async function serve(page: Page, url: string): Promise<URL[]> {
  const asked: URL[] = [];
  await page.route(url, (route) => {
    asked.push(new URL(route.request().url()));
    return route.fulfill({ contentType: "image/png", body: png });
  });
  return asked;
}
async function failThredds(page: Page) {
  await mockThredds(page); // first, so that the failing route below wins
  await page.route("**/coastwatch.noaa.gov/thredds/wms/**", (r) => r.fulfill({ status: 404, body: "" }));
}
const active = (page: Page) =>
  page.evaluate(() => {
    const cw = (window as unknown as { __cw: import("../src/ui/context").AppContext }).__cw;
    return cw.active.get(cw.store.get().layers[0]!.uid);
  });
const openLegend = async (page: Page) => {
  await page.getByRole("button", { name: "Legend (1)" }).click();
  const legend = page.locator("cw-legend");
  const name = legend.locator(".chip button.name");
  if ((await name.getAttribute("aria-expanded")) !== "true") await name.click();
  return legend;
};

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
});

test("an ERDDAP without CORS draws the eddies in its own colours, with the sea left clear", async ({
  page,
}) => {
  await failThredds(page);
  const asked = await serve(page, "**/coastwatch.noaa.gov/erddap/griddap/noaacweddymunsterdaily.*");
  await openApp(page, "?d=2026-12-09&l=cyclonic-eddy&v=-55,33,4");
  await expect.poll(() => active(page)).toEqual({ index: 1, status: "ok" });

  const tiles = asked.filter((u) => u.pathname.endsWith(".transparentPng"));
  expect(tiles.length).toBeGreaterThan(0);
  // The grids are stamped 00:00; ERDDAP would draw the next day's for noon.
  for (const u of tiles)
    expect(decodeURIComponent(u.search)).toContain("Label_cyclo[(2026-12-09T00:00:00Z)]");
  const canvas = page.locator("[class^=cw-picture-] canvas");
  await expect(canvas).toHaveCSS("filter", 'url("#cw-hide-white")');
  await expect(page.locator("#cw-hide-white")).toHaveCount(1);

  // Its own legend picture does not fit; ours has its colours and range.
  const scale = (await openLegend(page)).locator("figure.own [role=img]");
  await expect(scale).toHaveAttribute("aria-label", "Palette: 0 to 5000");

  // A click reads ERDDAP's value for the point, since the picture cannot be read.
  await mockJsonp(page, () => ({
    columnNames: ["time", "Label_cyclo"],
    rows: [["2026-12-09T00:00:00Z", 3231]],
  }));
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const link = page
    .locator("cw-point-popup")
    .getByRole("link", { name: /ERDDAP/ })
    .first();
  await expect(link).toHaveAttribute("href", /Label_cyclo.*2026-12-09T00/);
  await expect(page.locator("cw-point-popup tbody td").last()).toContainText("3231");
});

test("a day the server misses is not drawn with another day's data", async ({ page }) => {
  await failThredds(page);
  const asked = await serve(page, "**/coastwatch.noaa.gov/erddap/griddap/noaacweddymunsterdaily.*");
  const base = "https://coastwatch.noaa.gov/erddap/griddap/noaacweddymunsterdaily";
  await mockCoverage(page, {
    down: { "cyclonic-eddy": { state: "removed", since: "2026-12-14" } },
    sources: { [base]: { start: "2020-05-05", end: "2026-12-12", gaps: ["2026-12-08/2026-12-09"] } },
  });
  await openApp(page, "?d=2026-12-09&l=cyclonic-eddy&v=-55,33,4");
  await expect.poll(() => active(page)).toMatchObject({ status: "failed" });
  expect(asked).toEqual([]);
  const notice = page.locator("cw-nodata-notice .notice");
  await notice.getByRole("button", { name: /^Jump to/ }).click();
  await expect.poll(() => active(page)).toEqual({ index: 1, status: "ok" });
  expect(decodeURIComponent(asked[0]!.search)).toContain("(2026-12-07T00:00:00Z)");
});

test("a server that works in °C gets the range in °C and the selected hour", async ({ page }) => {
  await failThredds(page);
  const asked = await serve(page, "**/cwcgom.aoml.noaa.gov/thredds/wms/GOES19SSTHOURLY/**");
  await openApp(page, "?d=2026-12-12T16:00Z&l=acspog19-abil3-c");
  await expect.poll(() => active(page)).toEqual({ index: 1, status: "ok" });
  const q = asked[0]!.searchParams;
  expect(q.get("TIME")).toBe("2026-12-12T16:00:00Z");
  expect(q.get("COLORSCALERANGE")).toBe("0,37.35");
  // The legend keeps the layer's own units, so it is drawn here and not by the server.
  const legend = await openLegend(page);
  await expect(legend.locator("figure img")).toHaveCount(0);
  await expect(legend).toContainText("310.5");
});

test("a renamed NOAA CO-OPS file is asked for in the words its server knows", async ({ page }) => {
  const asked = await serve(page, "**/opendap.co-ops.nos.noaa.gov/thredds/wms/**");
  await openApp(page, "?d=2026-12-12&l=cbofsvib00");
  await expect.poll(() => active(page)).toMatchObject({ index: 0, status: "ok" });
  expect(asked[0]!.pathname).toContain("/2026/12/12/cbofs.t00z.20261212.vibrioprob.nc");
  expect(asked[0]!.searchParams.get("STYLES")).toBe("default-scalar/x-Rainbow");
  // CoastWatch's legend image has other colours than this server's maps.
  await expect((await openLegend(page)).locator("figure img")).toHaveCount(0);
});
