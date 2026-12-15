import { expect, test } from "@playwright/test";
import { openApp, state } from "./helpers";

const search = (page: import("@playwright/test").Page) => new URL(page.url()).search;

test.describe("URL state", () => {
  test("opens a shared link exactly", async ({ page }) => {
    await openApp(
      page,
      "?v=-75.5,38.25,6&d=2026-12-01&bm=esri-dark-gray&l=sla:o=60&l=ghrsst-blended-ospo:p=alg:r=275,300",
    );
    const s = await state(page);
    expect(s.view).toEqual({ center: [-75.5, 38.25], zoom: 6 });
    expect(s.date).toBe("2026-12-01");
    expect(s.basemap).toBe("esri-dark-gray");
    expect(s.layers.map((l) => l.id)).toEqual(["sla", "ghrsst-blended-ospo"]);
    await expect(page.getByLabel("Date (UTC)")).toHaveValue("2026-12-01");
  });

  test("updates the address bar as the date and layers change, and reload restores it", async ({ page }) => {
    await openApp(page, "?v=-68,23,3&d=2026-12-10");
    await page.getByRole("button", { name: "Previous date" }).click();
    await expect.poll(() => search(page)).toContain("d=2026-12-09");
    await page.keyboard.press("l");
    await page.locator("cw-layers-panel").getByRole("searchbox").fill("sea level anomaly");
    await page.locator("cw-layers-panel input[type=checkbox]").first().check();
    await expect.poll(() => search(page)).toMatch(/&l=[a-z0-9-]+$/);
    const before = search(page);
    await page.reload();
    await page.waitForFunction(() => Boolean((window as unknown as { __cw?: unknown }).__cw));
    expect(search(page)).toBe(before);
    expect((await state(page)).date).toBe("2026-12-09");
  });

  test("Back undoes a layer change", async ({ page }) => {
    await openApp(page, "?v=-68,23,3&d=2026-12-10&l=sla");
    await page.keyboard.press("l");
    await page.locator("cw-layers-panel").getByRole("searchbox").fill("blended night 2016-present");
    await page
      .locator("cw-layers-panel")
      .getByLabel("Blended 5km Night (2016-present)", { exact: true })
      .check();
    await expect.poll(() => search(page)).toContain("l=ghrsst-blended-ospo");
    await page.goBack();
    await expect.poll(async () => (await state(page)).layers.map((l) => l.id)).toEqual(["sla"]);
  });

  test("legacy CoastWatch permalinks still work", async ({ page }) => {
    await openApp(page, "?layer1=ghrsstBlendedOSPOd&layer2=SLAc&lat=30&lon=-80&z=5&date=20261205");
    const s = await state(page);
    expect(s.layers.map((l) => l.id)).toEqual(["ghrsst-blended-ospo", "sla"]);
    expect(s.view).toEqual({ center: [-80, 30], zoom: 5 });
    expect(s.date).toBe("2026-12-05");
    expect(search(page)).toBe("?v=-80,30,5&d=2026-12-05&l=ghrsst-blended-ospo&l=sla");
  });
});
