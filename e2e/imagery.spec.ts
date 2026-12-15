import { expect, test } from "@playwright/test";
import { mockImagery, openApp, state, waitForRender } from "./helpers";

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
    await panel.getByLabel("NOAA-21 VIIRS True Color", { exact: true }).check();
    expect((await state(page)).layers.map((l) => l.id)).toEqual(["tc-n21"]);
    await expect(panel.getByLabel("NOAA-20 VIIRS True Color", { exact: true })).not.toBeChecked();
    await panel.getByLabel("GOES-18 ABI True Color (10 min)", { exact: true }).check();
    expect((await state(page)).layers.map((l) => l.id)).toEqual(["tc-goes18"]);
    await expect(panel.getByLabel("NOAA-21 VIIRS True Color", { exact: true })).not.toBeChecked();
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

  test("the unavailable night-lights layers cannot be turned on", async ({ page }) => {
    await openApp(page);
    await page.keyboard.press("l");
    const panel = page.locator("cw-layers-panel");
    await panel.getByRole("searchbox").fill("night-time radiance");
    await expect(
      panel.getByLabel("S-NPP VIIRS Night-time Radiance (nightly)", { exact: true }).first(),
    ).toBeDisabled();
  });
});
