import { expect, test } from "@playwright/test";
import { mockThredds, openApp } from "./helpers";

test.describe("gridded (thredds-wms) layers", () => {
  test("request tiles for the selected date, re-request on date change, never report 'no renderer'", async ({
    page,
  }) => {
    const urls = await mockThredds(page);
    await openApp(page, "?v=-68,23,3&d=2026-12-10&l=sla&l=ghrsst-blended-ospo:p=alg:r=275,300");
    await expect.poll(() => urls.length).toBeGreaterThan(0);

    const wms = (id: string) => urls.filter((u) => u.includes(id));
    expect(wms("AltimetryBlendedGlobal/2026/rads_global_nrt_sla_20261210_20261211").length).toBeGreaterThan(
      0,
    );
    const sst = wms("Blended/SST5km/Night/GHRSSTOSPO/")[0] ?? "";
    expect(sst).toContain("20261210");
    const q = new URL(sst).searchParams;
    expect(q.get("CRS")).toBe("EPSG:3857");
    expect(q.get("STYLES")).toMatch(/\/alg$/);
    expect(q.get("COLORSCALERANGE")).toBe("275,300");

    urls.length = 0;
    await page.getByRole("button", { name: "Previous date" }).click();
    await expect.poll(() => wms("20261209").length).toBeGreaterThan(0);
    expect(wms("rads_global_nrt_sla_20261209_20261210").length).toBeGreaterThan(0);

    await expect(page.locator("body")).not.toContainText("no renderer");
    await expect(page.locator("body")).not.toContainText("No data for");
  });
});
