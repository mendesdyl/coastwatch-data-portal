import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { layerToggle, mockImagery, openApp, setLayer, state, waitForRender } from "./helpers";

const tilePng = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));
const OCVIEW = "/ocview/VIIRSJ1/truecolor/";

test.describe("imagery layers", () => {
  test("OCView tiles are requested for the selected date, 404s are silent, a new date re-requests", async ({
    page,
  }) => {
    const urls = await mockImagery(page);
    await openApp(page, "?v=-68,23,3&d=2026-12-10&l=tc-n20");
    await expect.poll(() => urls.filter((u) => u.includes(OCVIEW)).length).toBeGreaterThan(0);
    const tcUrls = () => urls.filter((u) => u.includes(OCVIEW));
    expect(tcUrls().every((u) => u.includes("/2026/20261210/"))).toBe(true);
    expect(tcUrls().some((u) => /\/\d+\/\d+_1\.png$/.test(u))).toBe(true); // an odd column: mocked 404

    // 404 tiles leave no error status and no page error.
    await waitForRender(page);
    await expect(page.locator("cw-status")).not.toContainText(/error|no data|failed/i);

    urls.length = 0;
    await page.getByRole("button", { name: "Previous date" }).click();
    await expect.poll(() => tcUrls().length).toBeGreaterThan(0);
    expect(tcUrls().every((u) => u.includes("/20261209/"))).toBe(true);
  });

  test("the land mask is not date dependent", async ({ page }) => {
    const urls = await mockImagery(page);
    await openApp(page, "?v=-68,23,3&d=2026-12-10&l=landmask");
    await expect.poll(() => urls.filter((u) => u.includes("/landmask/LonLat/v4/")).length).toBeGreaterThan(0);
    expect(urls.some((u) => /\/20261210\//.test(u))).toBe(false);
  });

  test("the imagery group is a radio: turning one on turns the other off", async ({ page }) => {
    await mockImagery(page);
    await openApp(page, "?v=-68,23,3&d=2026-12-10&l=tc-n20");
    await page.keyboard.press("l");
    const panel = page.locator("cw-layers-panel");
    await panel.getByRole("searchbox").fill("true color");
    await setLayer(panel, "NOAA-21 VIIRS True Color", true);
    expect((await state(page)).layers.map((l) => l.id)).toEqual(["tc-n21"]);
    await expect(layerToggle(panel, "NOAA-20 VIIRS True Color")).toHaveAttribute("aria-pressed", "false");
    await setLayer(panel, "GOES-18 ABI True Color (10 min)", true);
    expect((await state(page)).layers.map((l) => l.id)).toEqual(["tc-goes18"]);
    await expect(layerToggle(panel, "NOAA-21 VIIRS True Color")).toHaveAttribute("aria-pressed", "false");
  });

  test("GOES shows the time stepper and requests the 10-minute slot", async ({ page }) => {
    const urls = await mockImagery(page);
    await openApp(page, "?v=-68,23,3&d=2026-12-10T12:00Z&l=tc-goes19");
    const goes = () => urls.filter((u) => u.includes("GOES19_TRUECOLOR"));
    await expect.poll(() => goes().length).toBeGreaterThan(0);
    // 2026-12-10 is day 344.
    expect(goes().every((u) => u.includes("/20263441200/"))).toBe(true);

    const hour = page.getByLabel("Hour (UTC)");
    const minute = page.getByLabel("Minute (UTC)");
    await expect(hour).toBeVisible();
    await expect(hour).toHaveValue("12");
    await expect(minute).toHaveValue("00");
    urls.length = 0;
    await page.getByRole("button", { name: "Previous date" }).click(); // one 10-minute step back
    await expect(hour).toHaveValue("11");
    await expect(minute).toHaveValue("50");
    await expect.poll(() => goes().length).toBeGreaterThan(0);
    expect(goes().every((u) => u.includes("/20263441150/"))).toBe(true);
  });

  test("NOAA-20 night-lights come from GIBS for the selected date", async ({ page }) => {
    const urls: string[] = [];
    await page.route("**/gibs.earthdata.nasa.gov/**", (route) => {
      urls.push(route.request().url());
      return route.fulfill({
        contentType: "image/png",
        headers: { "access-control-allow-origin": "*" },
        body: tilePng,
      });
    });
    await openApp(page, "?v=-68,23,3&d=2026-12-10&l=x-viirsdnb");
    const dnb = () => urls.filter((u) => u.includes("VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance"));
    await expect.poll(() => dnb().length).toBeGreaterThan(0);
    expect(dnb().every((u) => u.includes("/default/2026-12-10/GoogleMapsCompatible_Level8/"))).toBe(true);

    urls.length = 0;
    await page.getByRole("button", { name: "Previous date" }).click();
    await expect.poll(() => dnb().length).toBeGreaterThan(0);
    expect(dnb().every((u) => u.includes("/2026-12-09/"))).toBe(true);
  });

  test("the S-NPP night-lights layer is marked ended and the old NGDC service is not called", async ({
    page,
  }) => {
    const ngdc: string[] = [];
    await page.route("**/gis.ngdc.noaa.gov/arcgis/rest/services/NPP_VIIRS_DNB/**", (route) => {
      ngdc.push(route.request().url());
      return route.abort();
    });
    await openApp(page);
    await page.keyboard.press("l");
    const panel = page.locator("cw-layers-panel");
    await panel.getByRole("searchbox").fill("night-time radiance");
    await expect(layerToggle(panel, "VIIRS Night-time Radiance, NOAA-20 (nightly)")).toBeEnabled();
    await expect(layerToggle(panel, "S-NPP VIIRS Night-time Radiance (nightly)")).toHaveAttribute(
      "title",
      /GIBS has S-NPP DNB tiles up to 2026-11-02/,
    );
    expect(ngdc).toEqual([]);
  });

  test("coastline and border reference layers load static GIBS tiles", async ({ page }) => {
    const urls: string[] = [];
    await page.route("**/gibs.earthdata.nasa.gov/**", (route) => {
      urls.push(route.request().url());
      return route.fulfill({
        contentType: "image/png",
        headers: { "access-control-allow-origin": "*" },
        body: tilePng,
      });
    });
    await openApp(page, "?v=-68,32,3&d=2026-12-10&l=ref-coastline&l=ref-countries");
    await expect
      .poll(() => urls.some((u) => u.includes("/Coastlines/default/GoogleMapsCompatible_Level9/")))
      .toBe(true);
    await expect
      .poll(() => urls.some((u) => u.includes("/Reference_Features/default/GoogleMapsCompatible_Level9/")))
      .toBe(true);
    expect(urls.some((u) => /2026-12-10/.test(u) && /Coastlines|Reference_Features/.test(u))).toBe(false);
  });
});
