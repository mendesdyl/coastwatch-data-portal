import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openApp } from "./helpers";

// A real .htmlTable answer (banner, the data table, footer; scripts and images removed) saved from NOAA; CI never calls NOAA.
const tile = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));
const erddapPage = readFileSync(new URL("./fixtures/erddap-point.htmlTable.html", import.meta.url));
const SHORT = "GHRSST-Blended Night OSPO";
const QUERY = "?v=-68,38,5&d=2026-12-10&l=ghrsst-blended-ospo";
const RELAY = "https://relay.test/";

/** Answer ERDDAP's .htmlTable with the fixture and everything else under /erddap/ with a stub page; record URLs. */
async function mockErddap(page: Page): Promise<string[]> {
  const urls: string[] = [];
  await page.context().route("**/erddap/**", (route) => {
    const url = route.request().url();
    urls.push(url);
    if (url.endsWith(".css")) return route.fulfill({ status: 200, contentType: "text/css", body: "" });
    if (url.includes(".htmlTable?"))
      return route.fulfill({ status: 200, contentType: "text/html", body: erddapPage });
    return route.fulfill({ status: 200, contentType: "text/html", body: "<title>ERDDAP stub</title>" });
  });
  return urls;
}

async function clickMapCentre(page: Page) {
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function erddapSnapshot(page: Page, maxTime: string | null) {
  await page.route("**/snapshots/erddap.json", (route) =>
    maxTime
      ? route.fulfill({
          json: {
            generated: "2026-12-15T00:00:00Z",
            datasets: { noaacwBLENDEDsstDaily: { maxTime, timeSpacing: 86400 } },
          },
        })
      : route.fulfill({ status: 404, body: "" }),
  );
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

const popupOf = (page: Page) => page.getByRole("dialog", { name: /Details at/ });

test.describe("ERDDAP table in the point popup", () => {
  test("a sandboxed, cropped frame of the .htmlTable page; the overlay opens the ERDDAP page in a new tab", async ({
    page,
  }) => {
    await mockErddap(page);
    await openApp(page, QUERY);
    await clickMapCentre(page);
    const popup = popupOf(page);
    const frame = popup.locator("iframe");
    await expect(frame).toHaveCount(1);
    await expect(frame).toHaveAttribute("sandbox", "");
    await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
    await expect(frame).toHaveAttribute("title", `ERDDAP value table: ${SHORT}, 2026-12-10`);
    const src = decodeURIComponent((await frame.getAttribute("src")) ?? "");
    expect(src).toContain("/erddap/griddap/noaacwBLENDEDsstDaily.htmlTable?analysed_sst");
    expect(src).toContain("(2026-12-10T12:00:00Z)");
    expect(src).toMatch(/\[\(3[78](?:\.\d+)?\)\]\[\(-6[78](?:\.\d+)?\)\]/);
    // The "can't share" sentence goes; the text link stays as the keyboard path.
    await expect(popup).not.toContainText("can't share values");
    await expect(popup.getByRole("link", { name: `Open value in ERDDAP: ${SHORT}` })).toBeVisible();
    await expect(popup.locator("cw-erddap-frame [role=status]")).toHaveCount(0); // loaded

    const overlay = popup.locator("cw-erddap-frame a.overlay");
    const [tab] = await Promise.all([page.context().waitForEvent("page"), overlay.click()]);
    await tab.waitForURL(/noaacwBLENDEDsstDaily\.htmlTable\?/);
    expect(decodeURIComponent(tab.url())).toContain("(2026-12-10T12:00:00Z)");
    await tab.close();
  });

  test("the popup is wider while a frame shows, and the data table is inside the visible crop", async ({
    page,
  }) => {
    await mockErddap(page);
    await openApp(page, QUERY);
    await clickMapCentre(page);
    const popup = popupOf(page);
    await expect(popup.locator("iframe")).toHaveCount(1);
    const width = (await popup.boundingBox())!.width;
    expect(width).toBeGreaterThan(400);
    const { cropTop, height } = (
      (await (await page.request.get("/config/app.json")).json()) as {
        ui: { pointFrame: { cropTop: number; height: number } };
      }
    ).ui.pointFrame;
    const f = page.frames().find((fr) => fr.url().includes(".htmlTable?"))!;
    await expect(f.locator("table.erd")).toBeVisible();
    const t = await f.evaluate(() => {
      const r = document.querySelector("table.erd")!.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    });
    // Table top sits just below the crop line (a little margin is fine); its bottom is inside the box.
    expect(t.top - cropTop).toBeGreaterThanOrEqual(0);
    expect(t.top - cropTop).toBeLessThanOrEqual(16);
    expect(t.bottom - cropTop).toBeLessThanOrEqual(height);
    // The banner is above the crop: the first table in the page ends before the data table starts.
    const banner = await f.evaluate(
      () => document.querySelector("table.compact")!.getBoundingClientRect().bottom,
    );
    expect(banner).toBeLessThanOrEqual(t.top);
  });

  test("the overlay shows a focus/hover outline; axe is clean; Esc still closes to the map", async ({
    page,
  }) => {
    await mockErddap(page);
    await openApp(page, QUERY);
    await clickMapCentre(page);
    const popup = popupOf(page);
    const overlay = popup.locator("cw-erddap-frame a.overlay");
    await overlay.hover();
    await expect(overlay).toHaveCSS("outline-style", "solid");
    await expect(overlay).toHaveCSS("outline-width", "2px");
    expect(await axe(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    await expect(page.locator("#map")).toBeFocused();
  });

  test("a host that cannot be framed shows the link and no iframe", async ({ page }) => {
    await mockErddap(page);
    await erddapSnapshot(page, null);
    await page.route("**/cwcgom.aoml.noaa.gov/thredds/**", (route) =>
      route.fulfill({ status: 200, contentType: "image/png", body: tile }),
    );
    await openApp(page, "?v=-68,38,5&d=2026-12-10&l=seascapes8");
    await clickMapCentre(page);
    const popup = popupOf(page);
    await expect(popup.locator("li")).toHaveCount(1);
    await expect(popup.locator("iframe")).toHaveCount(0);
    await expect(popup).toContainText("open the value in ERDDAP");
  });

  test("with the relay there is no frame", async ({ page }) => {
    await mockErddap(page);
    await page.route("**/config/app.json", async (route) => {
      const app = (await (await route.fetch()).json()) as { relay: { url: string | null } };
      app.relay.url = RELAY;
      await route.fulfill({ json: app });
    });
    await page.route(`${RELAY}**`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/xml",
        headers: { "access-control-allow-origin": "*" },
        body: `<?xml version="1.0"?><FeatureInfoResponse><FeatureInfo><time>2026-12-10T12:00:00.000Z</time><value>294.71</value></FeatureInfo></FeatureInfoResponse>`,
      }),
    );
    await openApp(page, QUERY);
    await clickMapCentre(page);
    const popup = popupOf(page);
    await expect(popup.locator(".value")).toHaveText("294.7");
    await expect(popup.locator("iframe")).toHaveCount(0);
  });

  test("only the top three layers get a frame; the fourth keeps the link", async ({ page }) => {
    await mockErddap(page);
    await openApp(page, `${QUERY}&l=ghrsst-blended-star&l=ghrsst-bld-dnospo&l=ghrsst-bld-diurn-ospo`);
    await clickMapCentre(page);
    const popup = popupOf(page);
    await expect(popup.locator("li")).toHaveCount(4);
    await expect(popup.getByRole("button", { name: "Next item" })).toHaveCount(0); // gridded rows are one page
    await expect(popup.locator("iframe")).toHaveCount(3);
    await expect(popup.locator("li").last().locator("iframe")).toHaveCount(0);
    await expect(popup.locator("li").last()).toContainText("open the value in ERDDAP");
  });

  test("when ERDDAP lacks the date there is no frame, only the lag message and link", async ({ page }) => {
    await mockErddap(page);
    await erddapSnapshot(page, "2026-12-08T12:00:00Z");
    await openApp(page, QUERY);
    await clickMapCentre(page);
    const popup = popupOf(page);
    await expect(popup).toContainText("ERDDAP has this product up to Dec 8.");
    await expect(popup.locator("iframe")).toHaveCount(0);
  });

  test("with no snapshot the frame is mounted anyway", async ({ page }) => {
    await mockErddap(page);
    await erddapSnapshot(page, null);
    await openApp(page, QUERY);
    await clickMapCentre(page);
    await expect(popupOf(page).locator("iframe")).toHaveCount(1);
  });
});
