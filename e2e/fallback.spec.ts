// A layer whose own service fails moves to its next one. The fallback is added to the config here, by
// route interception, so the test does not depend on which layers the portal gives one.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { mockThredds, openApp, openOnTheMap, state } from "./helpers";

const tile = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));
const TITLE = "Sea Level Anomaly (NRT)";
const CREDIT = "Generated using Example Service Information; https://doi.org/10.0000/example";

/** Give SLA an xyz-time fallback, fail its THREDDS tiles, and answer the fallback with `status`. */
async function open(page: Page, fallbackStatus: 200 | 500) {
  await page.route("**/config/layers/gridded.json", async (route) => {
    const res = await route.fetch();
    const json = (await res.json()) as { layers: { id: string; fallbacks?: unknown[] }[] };
    json.layers.find((l) => l.id === "sla")!.fallbacks = [
      {
        service: "nasa-gibs",
        product: "Stand-in",
        attribution: CREDIT,
        source: {
          type: "xyz-time",
          url: "https://fallback.test/{z}/{x}/{y}.png",
          projection: "EPSG:3857",
          tileSize: 256,
          minZoom: 0,
          maxZoom: 7,
        },
      },
    ];
    await route.fulfill({ response: res, json });
  });
  await mockThredds(page); // first, so that the failing route below wins
  await page.route("**/coastwatch.noaa.gov/thredds/wms/**", (route) =>
    route.fulfill({ status: 500, body: "" }),
  );
  await page.route("**/fallback.test/**", (route) =>
    fallbackStatus === 200
      ? route.fulfill({ contentType: "image/png", body: tile })
      : route.fulfill({ status: 500, body: "" }),
  );
  await openApp(page, "?d=2026-12-09&l=sla");
}

const active = (page: Page) =>
  page.evaluate(() => {
    const cw = (
      window as unknown as {
        __cw: { store: { get(): { layers: { uid: string }[] } }; active: { get(u: string): unknown } };
      }
    ).__cw;
    return cw.active.get(cw.store.get().layers[0]!.uid);
  });
const notice = (page: Page) => page.locator("cw-nodata-notice .notice");

test.describe("fallback services", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
  });

  test("switches to the next service, says so and credits it", async ({ page }) => {
    await open(page, 200);
    await expect.poll(() => active(page)).toEqual({ index: 1, status: "ok" });
    await expect(page.locator("cw-status")).toContainText(
      `CoastWatch THREDDS could not draw this date; showing`,
    );
    await expect(notice(page)).toHaveCount(0);
    expect((await state(page)).layers).toHaveLength(1);

    const sec = await openOnTheMap(page);
    await expect(sec.locator(".via")).toContainText("via NASA GIBS");
    // This stand-in draws its own colours: no dead palette controls.
    await expect(sec.getByRole("button", { name: `Edit palette: ${TITLE}` })).toHaveCount(0);
    const link = page.locator("cw-attribution a");
    await expect(link).toHaveAttribute("href", "https://doi.org/10.0000/example");
    await expect(page.locator("cw-attribution")).toContainText("Generated using Example Service Information");
    // The whole credit stays visible, so the controls above it make room.
    const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
    const credit = await box("cw-attribution .line");
    for (const sel of ["cw-datebar", "cw-legend"]) {
      const b = await box(sel);
      expect(b.y + b.height, sel).toBeLessThanOrEqual(credit.y + 1);
    }
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(axe.violations.filter((v) => ["serious", "critical"].includes(v.impact ?? ""))).toEqual([]);
  });

  test("shows the no-data notice only when every service fails", async ({ page }) => {
    await open(page, 500);
    await expect(notice(page)).toContainText(`${TITLE} has no data for 9 Dec 2026.`);
    expect(await active(page)).toEqual({ index: 0, status: "failed" });
    await expect(notice(page)).toHaveCount(1);
  });
});
