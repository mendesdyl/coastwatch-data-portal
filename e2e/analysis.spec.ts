import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { mockJsonp, openApp, sstPoint } from "./helpers";

const png = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));
const SST = "Blended 5km Night (2016-present)";
const SHORT = "GHRSST-Blended Night OSPO";
const QUERY = "?v=-68,38,5&d=2026-12-10&l=ghrsst-blended-ospo";
const RELAY = "https://relay.test/";

/** Answer every ERDDAP request with the fixture PNG and record the URLs. */
async function mockErddap(page: Page): Promise<string[]> {
  const urls: string[] = [];
  await page.route("**/coastwatch.noaa.gov/erddap/**", (route) => {
    urls.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "image/png", body: png });
  });
  return urls;
}

/** Turn the relay on for this page: app.json gets a relay URL, and the stub answers GetFeatureInfo and ERDDAP JSON. */
async function withRelay(page: Page): Promise<string[]> {
  const targets: string[] = [];
  await page.route("**/config/app.json", async (route) => {
    const res = await route.fetch();
    const app = (await res.json()) as { relay: { url: string | null } };
    app.relay.url = RELAY;
    await route.fulfill({ json: app });
  });
  await page.route(`${RELAY}**`, (route) => {
    const target = new URL(route.request().url()).searchParams.get("url") ?? "";
    targets.push(target);
    const cors = { "access-control-allow-origin": "*" };
    if (target.includes("GetFeatureInfo")) {
      return route.fulfill({
        status: 200,
        contentType: "application/xml",
        headers: cors,
        body: `<?xml version="1.0"?><FeatureInfoResponse><FeatureInfo><time>2026-12-10T12:00:00.000Z</time><value>294.71</value></FeatureInfo></FeatureInfoResponse>`,
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: cors,
      body: JSON.stringify({
        table: {
          columnNames: ["time", "latitude", "longitude", "analysed_sst"],
          columnUnits: ["UTC", "degrees_north", "degrees_east", "kelvin"],
          rows: [
            ["2026-12-08T12:00:00Z", 38.025, -67.975, 290.1],
            ["2026-12-09T12:00:00Z", 38.025, -67.975, 290.6],
            ["2026-12-10T12:00:00Z", 38.025, -67.975, 291.2],
          ],
        },
      }),
    });
  });
  return targets;
}

/** snapshots/erddap.json saying ERDDAP's copy of the SST dataset ends at `maxTime`; null answers 404 (no snapshot). */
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

async function clickMapCentre(page: Page) {
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function openTool(page: Page) {
  const btn = page.getByRole("button", { name: "Active layers" });
  if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
  await page
    .locator("cw-active-section")
    .getByRole("button", { name: `Time series at a point: ${SST}` })
    .click();
  await expect(page.getByRole("dialog", { name: `Time series: ${SST}` })).toBeVisible();
  // The window's content is slotted into <cw-float-window>, so scope queries to the tool element.
  return page.locator("cw-timeseries");
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

test.describe("point value on click", () => {
  // ERDDAP is answered by JSONP here (point-values.spec.ts has the table itself); CI never calls NOAA.
  test.beforeEach(async ({ page }) => {
    await mockJsonp(page, () => sstPoint(296.12));
  });

  test("without the relay: lat/lon and an ERDDAP link per gridded layer", async ({ page }) => {
    await openApp(page, `${QUERY}&l=gibs-blue-marble`);
    await clickMapCentre(page);
    const popup = page.getByRole("dialog", { name: /Details at/ });
    await expect(popup).toBeVisible();
    await expect(popup).toContainText("38°N, 68°W");
    // Only the gridded layer is listed, not the imagery one.
    await expect(popup.locator("li")).toHaveCount(1);
    const link = popup.getByRole("link", { name: `Open value in ERDDAP: ${SHORT}` });
    const href = (await link.getAttribute("href")) ?? "";
    expect(href).toContain("/erddap/griddap/noaacwBLENDEDsstDaily.htmlTable?analysed_sst");
    expect(decodeURIComponent(href)).toContain("(2026-12-10T12:00:00Z)");
    expect(decodeURIComponent(href)).toMatch(/\[\(3[78](?:\.\d+)?\)\]\[\(-6[78](?:\.\d+)?\)\]/);
    await expect(popup.locator("tbody tr").first().locator(".value")).toHaveText("296.1");
    expect(await axe(page)).toEqual([]);
  });

  test("when ERDDAP's copy ends before the date, it says so and links ERDDAP's newest date", async ({
    page,
  }) => {
    await erddapSnapshot(page, "2026-12-08T12:00:00Z");
    await openApp(page, QUERY);
    await clickMapCentre(page);
    const popup = page.getByRole("dialog", { name: /Details at/ });
    await expect(popup).toContainText("ERDDAP has this product up to Dec 8.");
    await expect(popup.getByRole("link", { name: `Open value in ERDDAP: ${SHORT}` })).toHaveCount(0);
    const link = popup.getByRole("link", { name: `Open Dec 8 value in ERDDAP: ${SHORT}` });
    await expect(link).toHaveText(/Open Dec 8 value in ERDDAP/);
    const href = decodeURIComponent((await link.getAttribute("href")) ?? "");
    expect(href).toContain("noaacwBLENDEDsstDaily.htmlTable?analysed_sst");
    expect(href).toContain("(2026-12-08T12:00:00Z)");
    expect(href).not.toContain("2026-12-10");
    await expect(popup.locator(".name")).toContainText("2026-12-10"); // the map's date is still shown
    expect(await axe(page)).toEqual([]);
  });

  test("when ERDDAP has the date, or the snapshot is missing, the link is for the date", async ({ page }) => {
    for (const maxTime of ["2026-12-10T12:00:00Z", null]) {
      await page.unroute("**/snapshots/erddap.json"); // only this one: the map stays mocked
      await erddapSnapshot(page, maxTime);
      await openApp(page, QUERY);
      await clickMapCentre(page);
      const popup = page.getByRole("dialog", { name: /Details at/ });
      const link = popup.getByRole("link", { name: `Open value in ERDDAP: ${SHORT}` });
      expect(decodeURIComponent((await link.getAttribute("href")) ?? ""), String(maxTime)).toContain(
        "(2026-12-10T12:00:00Z)",
      );
      await expect(popup).not.toContainText("ERDDAP has this product");
    }
  });

  test("Esc closes it and focus returns to the map; Enter on the map asks about the centre", async ({
    page,
  }) => {
    await openApp(page, QUERY);
    await page.locator("#map").focus();
    await page.keyboard.press("Enter");
    const popup = page.getByRole("dialog", { name: /Details at/ });
    await expect(popup).toBeVisible();
    await expect(popup).toContainText("38°N, 68°W");
    await expect(popup).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    await expect(page.locator("#map")).toBeFocused();
  });

  test("no popup when no gridded layer is visible", async ({ page }) => {
    await openApp(page, "?v=-68,38,5&d=2026-12-10&l=gibs-blue-marble");
    await clickMapCentre(page);
    await page.waitForTimeout(600);
    await expect(page.getByRole("dialog", { name: /Details at/ })).toHaveCount(0);
  });

  test("a click that draws a search point is not also a point query", async ({ page }) => {
    await openApp(page, QUERY);
    const btn = page.getByRole("button", { name: "Level-1/2 search" });
    if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
    const panel = page.locator("cw-l2-panel");
    await panel.getByRole("button", { name: "Draw point" }).click();
    const box = (await page.locator("#map").boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.4);
    await expect(panel.locator("[data-role=shape]")).toContainText("Point at");
    await page.waitForTimeout(700); // past the single-click delay
    await expect(page.getByRole("dialog", { name: /Details at/ })).toHaveCount(0);
  });

  test("with the relay: the value and units come from GetFeatureInfo", async ({ page }) => {
    const targets = await withRelay(page);
    await openApp(page, QUERY);
    await clickMapCentre(page);
    const popup = page.getByRole("dialog", { name: /Details at/ });
    const own = popup.locator("tbody tr").first();
    await expect(own.locator(".value")).toHaveText("294.7");
    await expect(own.locator(".unit")).toHaveText(/^K/);
    await expect(popup).toContainText("(kelvin)");
    expect(targets.some((t) => t.includes("REQUEST=GetFeatureInfo") && t.includes("20261210000000-"))).toBe(
      true,
    );
  });
});

test.describe("time series at a point", () => {
  test("opens from the selected date to the date bar's To date when one is set", async ({ page }) => {
    await mockErddap(page);
    await openApp(page, `${QUERY}&d2=2026-12-12`);
    const tool = await openTool(page);
    await expect(tool.getByLabel("Start", { exact: true })).toHaveValue("2026-12-10");
    await expect(tool.getByLabel("End", { exact: true })).toHaveValue("2026-12-12");
  });

  test("opens with the default window and shows the ERDDAP PNG with CSV, JSON and ERDDAP links", async ({
    page,
  }) => {
    const urls = await mockErddap(page);
    await openApp(page, QUERY);
    const tool = await openTool(page);
    await expect(tool).toBeVisible();
    await expect(tool.getByLabel("Start", { exact: true })).toHaveValue("2026-11-25");
    await expect(tool.getByLabel("End", { exact: true })).toHaveValue("2026-12-10");
    await expect(tool.getByLabel("Latitude", { exact: true })).toHaveValue("38");
    await expect(tool.getByLabel("Longitude", { exact: true })).toHaveValue("-68");
    const img = tool.locator("img.png");
    await expect(img).toBeVisible();
    const src = (await img.getAttribute("src")) ?? "";
    expect(src).toBe(
      "https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDsstDaily.png?analysed_sst%5B(2026-11-25T12:00:00Z):(2026-12-10T12:00:00Z)%5D%5B(38)%5D%5B(-68)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420",
    );
    expect(urls).toContain(src);
    await expect(img).toHaveJSProperty("complete", true);
    await expect(tool.getByRole("link", { name: /^CSV/ })).toHaveAttribute(
      "href",
      /noaacwBLENDEDsstDaily\.csv\?analysed_sst/,
    );
    await expect(tool.getByRole("link", { name: /^JSON/ })).toHaveAttribute("href", /\.json\?analysed_sst/);
    await expect(tool.getByRole("link", { name: /^Open in ERDDAP/ })).toHaveAttribute(
      "href",
      /\.graph\?analysed_sst/,
    );
    expect(await axe(page)).toEqual([]);
  });

  test("a typed point and window change the graph; dates never go past the latest allowed", async ({
    page,
  }) => {
    await mockErddap(page);
    await openApp(page, QUERY);
    const tool = await openTool(page);
    await tool.getByLabel("Latitude", { exact: true }).fill("12.5");
    await tool.getByLabel("Longitude", { exact: true }).fill("-100.25");
    await tool.getByLabel("Start", { exact: true }).fill("2026-01-01");
    await tool.getByLabel("End", { exact: true }).fill("2099-01-31");
    await tool.getByRole("button", { name: "Show time series" }).click();
    const src = (await tool.locator("img.png").getAttribute("src")) ?? "";
    expect(decodeURIComponent(src)).toContain("(2026-01-01T12:00:00Z):(");
    expect(src).toContain("%5B(12.5)%5D%5B(-100.25)%5D");
    expect(src).not.toContain("2099");
    await expect(tool.getByRole("status")).toContainText("Dates adjusted");
    await expect(tool.getByLabel("End", { exact: true })).not.toHaveValue("2099-01-31");
  });

  test("the end date stops at ERDDAP's newest date when ERDDAP's copy lags the map", async ({ page }) => {
    await erddapSnapshot(page, "2026-12-08T12:00:00Z");
    await mockErddap(page);
    await openApp(page, QUERY);
    const tool = await openTool(page);
    await expect(tool.getByLabel("End", { exact: true })).toHaveValue("2026-12-08");
    await expect(tool.getByLabel("Start", { exact: true })).toHaveValue("2026-11-25");
    await expect(tool.getByRole("status")).toContainText("ERDDAP has this product up to Dec 8.");
    const src = decodeURIComponent((await tool.locator("img.png").getAttribute("src")) ?? "");
    expect(src).toContain("(2026-11-25T12:00:00Z):(2026-12-08T12:00:00Z)");
    await expect(tool.getByLabel("End", { exact: true })).toHaveAttribute("max", "2026-12-08");
  });

  test("an invalid latitude is reported", async ({ page }) => {
    await mockErddap(page);
    await openApp(page, QUERY);
    const tool = await openTool(page);
    await tool.getByLabel("Latitude", { exact: true }).fill("95");
    await tool.getByRole("button", { name: "Show time series" }).click();
    await expect(tool.getByRole("alert").filter({ hasText: "Latitude" })).toBeVisible();
  });

  test("removing the layer closes the tool and takes its marker", async ({ page }) => {
    await mockErddap(page);
    await openApp(page, QUERY);
    const tool = await openTool(page);
    const marked = () =>
      page.evaluate(() => {
        const { map } = (window as unknown as { __cw: import("../src/ui/context").AppContext }).__cw.map;
        const layer = map
          .getLayers()
          .getArray()
          .find((l) => l.get("role") === "point-marker") as import("ol/layer/Vector").default;
        return layer.getSource()!.getFeatures().length;
      });
    await expect.poll(marked).toBe(1);
    await page.evaluate(() => {
      const { store } = (window as unknown as { __cw: import("../src/ui/context").AppContext }).__cw;
      store.update((s) => ({ ...s, layers: [] }));
    });
    await expect(tool).toHaveCount(0);
    expect(await marked()).toBe(0);
  });

  test("Esc closes the tool and focus returns to its button", async ({ page }) => {
    await mockErddap(page);
    await openApp(page, QUERY);
    const tool = await openTool(page);
    await page.keyboard.press("Escape");
    await expect(tool).toHaveCount(0);
    await expect(
      page.locator("cw-active-section").getByRole("button", { name: `Time series at a point: ${SST}` }),
    ).toBeFocused();
  });

  test("Pick on map takes the next click as the point", async ({ page }) => {
    await mockErddap(page);
    await openApp(page, QUERY);
    const tool = await openTool(page);
    await tool.getByRole("button", { name: "Pick on map" }).click();
    const dialog = page.getByRole("dialog", { name: `Time series: ${SST}` });
    await expect(dialog).toBeHidden();
    await clickMapCentre(page);
    await expect(dialog).toBeVisible();
    await expect(tool.getByLabel("Latitude", { exact: true })).toHaveValue(/^3[78]\.?\d*$/);
    await expect(page.getByRole("dialog", { name: /Details at/ })).toHaveCount(0); // the click was a pick, not a query
  });

  test("with the relay: an SVG chart, a data table and the same links", async ({ page }) => {
    const targets = await withRelay(page);
    await openApp(page, QUERY);
    const tool = await openTool(page);
    const svg = tool.getByRole("img", { name: /Line chart/ });
    await expect(svg).toBeVisible();
    await expect(svg.locator("path.line")).toHaveCount(1);
    await expect(tool.locator("img.png")).toHaveCount(0);
    expect(targets.some((t) => t.includes("noaacwBLENDEDsstDaily.json?analysed_sst"))).toBe(true);
    await tool.getByText(/Data table/).click();
    await expect(tool.getByRole("cell", { name: "291.2" })).toBeVisible();
    await expect(tool.getByRole("link", { name: /^CSV/ })).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });

  test("on a phone the tool is a full-width sheet", async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "phone layout only");
    await mockErddap(page);
    await openApp(page, QUERY);
    const tool = await openTool(page);
    const panel = tool.first();
    const box = (await panel.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(Math.round(box.width)).toBe(vp.width);
    expect(Math.round(box.y + box.height)).toBe(vp.height);
    await expect(tool.locator("img.png")).toBeVisible();
    const img = (await tool.locator("img.png").boundingBox())!;
    expect(img.x + img.width).toBeLessThanOrEqual(vp.width);
  });
});
