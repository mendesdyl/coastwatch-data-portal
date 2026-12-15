import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp, state } from "./helpers";
import { readFileSync } from "node:fs";

// Everything here is mocked: no request leaves for NOAA, Esri or the snapshot job.
const tile = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));
const cors = { "access-control-allow-origin": "*" };
const series = (n: number, base: number, slope: number) =>
  Array.from({ length: n }, (_v, i) => [
    2007 + i,
    Math.round((base + slope * i + (i % 3) * 0.1) * 1000) / 1000,
    0.2,
  ]);
const monthly = (years: number) =>
  Array.from({ length: years * 12 }, (_v, i) => [
    2007 + Math.floor(i / 12),
    (i % 12) + 1,
    15 + (i % 12),
    0.4,
  ]);

async function mockToolkit(page: Page): Promise<string[]> {
  const requested: string[] = [];
  await page.route("**/snapshots/epa-estuaries.json", (r) =>
    r.fulfill({
      json: {
        generated: "2026-12-14T00:00:00Z",
        estuaries: [
          { id: "al-mob", state: "AL", name: "Mobile Bay", lon: -87.979, lat: 30.436 },
          { id: "ca-mon", state: "CA", name: "Monterey Bay", lon: -121.903, lat: 36.804 },
        ],
      },
    }),
  );
  await page.route("**/snapshots/epa-series.json", (r) =>
    r.fulfill({
      json: {
        generated: "x",
        columns: { annual: ["year", "sst", "sd"], monthly: ["year", "month", "sst", "sd"] },
        series: {
          "al-mob": { annual: series(15, 22, 0.05), monthly: monthly(15) },
          "ca-mon": { annual: series(15, 12, 0.02), monthly: monthly(15) },
        },
      },
    }),
  );
  await page.route("**/snapshots/sdd-ponds.json", (r) =>
    r.fulfill({
      json: {
        generated: "x",
        year: 2024,
        ponds: [
          { id: "BA-391", town: "Barnstable", name: "Mill Pond", lon: -70.385, lat: 41.709, sdd: 1.52 },
          { id: "BA-411", town: "Barnstable", name: "Hinckley Pond", lon: -70.324, lat: 41.704, sdd: 2.72 },
        ],
      },
    }),
  );
  await page.route("**/snapshots/sdd-series.json", (r) =>
    r.fulfill({
      json: {
        generated: "x",
        columns: { annual: ["year", "sdd"], monthly: ["year", "month", "sdd"] },
        series: {
          "BA-391": {
            annual: [
              [1984, 1.4],
              [1985, 1.5],
              [1986, null],
            ],
            monthly: [[1984, 5, 1.08]],
          },
        },
      },
    }),
  );
  await page.route("**/data/pub0015/coastwatch/epa/sst/wkt/*.json", (r) => {
    requested.push(r.request().url());
    return r.fulfill({
      headers: cors,
      json: {
        paths: [
          [
            [-88.1, 30.2],
            [-87.9, 30.2],
            [-87.9, 30.7],
            [-88.1, 30.7],
            [-88.1, 30.2],
          ],
        ],
      },
    });
  });
  // ArcGIS services: images for the dynamic MapServers, an empty feature set for the FeatureServer.
  await page.route("**/mapservices.weather.noaa.gov/**", (r) => {
    requested.push(r.request().url());
    return r.fulfill({ status: 200, contentType: "image/png", body: tile });
  });
  await page.route("**/services8.arcgis.com/**", (r) => {
    requested.push(r.request().url());
    return r.fulfill({
      headers: cors,
      json: { features: [], fields: [], geometryType: "esriGeometryPolygon" },
    });
  });
  return requested;
}

async function openToolkit(page: Page) {
  await page.getByRole("button", { name: "Toolkit", exact: true }).click();
  const panel = page.locator("cw-toolkit-panel");
  await expect(panel).toBeVisible();
  return panel;
}

/** The graph window's content is slotted into <cw-float-window>: scope to the owning element. */
const chartWin = (page: Page) => page.locator("cw-toolkit-chart");

async function clickOnMap(page: Page, lon: number, lat: number) {
  // Close the drawer first (it can cover the map on phones), centre on the point, click the middle.
  await page.keyboard.press("Escape");
  await page.evaluate(
    ([x, y]) =>
      new Promise<void>((resolve) => {
        const api = (window as unknown as { __cw: { map: { map: import("ol/Map").default } } }).__cw.map;
        api.map.once("rendercomplete", () => resolve());
        void import("ol/proj").catch(() => null);
        const view = api.map.getView();
        const r = 6378137;
        view.setCenter([
          (x! * Math.PI * r) / 180,
          r * Math.log(Math.tan(Math.PI / 4 + (y! * Math.PI) / 360)),
        ]);
        view.setZoom(9);
      }),
    [lon, lat],
  );
  const box = await page.locator("#map").boundingBox();
  if (!box) throw new Error("no map");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test.describe("toolkit", () => {
  test("lists the modules, adds a Water service to the map and the URL", async ({ page }) => {
    const requested = await mockToolkit(page);
    await openApp(page);
    const panel = await openToolkit(page);
    const picker = panel.getByLabel("Choose a toolkit module");
    await expect(picker.locator("option")).toHaveText([
      "Water",
      "Estuaries",
      "Cape Cod Ponds",
      "GIS Services",
      "TurtleWatch",
    ]);
    await panel.getByLabel("USGS Stream Gauges").check();
    expect((await state(page)).layers.map((l) => l.id)).toContain("tk-usgs-gauges");
    await expect
      .poll(() => requested.some((u) => u.includes("USGS_Stream_Gauges/MapServer/export")))
      .toBe(true);
    await expect(page).toHaveURL(/tk-usgs-gauges/);
    // It shows up in Active layers and in the Source line.
    await page.getByRole("button", { name: /^Active layers/ }).click();
    await expect(page.locator("cw-active-section")).toContainText("USGS Stream Gauges");
    await expect(page.locator("cw-attribution")).toContainText("USGS");
    // Add a FeatureServer layer too.
    await page.getByRole("button", { name: "Toolkit", exact: true }).click();
    await panel.getByLabel("World Lakes (Esri)").check();
    await expect.poll(() => requested.some((u) => u.includes("Natural_Earth_World_Lakes"))).toBe(true);
  });

  test("a toolkit layer in the URL loads on a fresh visit", async ({ page }) => {
    await mockToolkit(page);
    await openApp(page, "?l=tk-nwm-lakes");
    expect((await state(page)).layers.map((l) => l.id)).toEqual(["tk-nwm-lakes"]);
  });

  test("selecting an estuary from the list opens graphs in a window with a trend line and the outline", async ({
    page,
  }) => {
    const requested = await mockToolkit(page);
    await openApp(page);
    const panel = await openToolkit(page);
    await panel.getByLabel("Choose a toolkit module").selectOption("estuaries");
    await panel.locator("#tk-record").selectOption("al-mob");
    const win = chartWin(page);
    // The graphs are not in the drawer.
    await expect(panel.locator("cw-series-chart")).toHaveCount(0);
    await expect(win.getByRole("dialog", { name: "Mobile Bay, AL" })).toBeVisible();
    const chart = win.locator("cw-series-chart");
    await expect(chart.getByRole("heading", { name: "Annual mean SST for Mobile Bay, AL" })).toBeVisible();
    await expect(chart.locator("svg circle.dot")).toHaveCount(15);
    await chart.getByText(/^Data table/).click();
    await expect(chart.getByRole("cell", { name: "22.15", exact: true }).first()).toBeVisible();
    // Trend line
    await win.getByRole("button", { name: "Trend line" }).click();
    await expect(chart.locator("path.trend")).toHaveCount(1);
    await expect(chart.getByText(/per decade \(R² \d\.\d\d, 15 points\)/)).toBeVisible();
    // Other graphs
    await win.getByRole("button", { name: "Monthly" }).click();
    await expect(chart.getByRole("heading", { name: "Monthly mean SST for Mobile Bay, AL" })).toBeVisible();
    await win.getByRole("button", { name: "By month" }).click();
    await win.locator("#tk-month").selectOption("3");
    await expect(chart.getByRole("heading", { name: "Mean SST in March for Mobile Bay, AL" })).toBeVisible();
    await expect(chart.locator("svg circle.dot")).toHaveCount(15);
    // Outline
    await win.getByRole("button", { name: "Outline on map" }).click();
    await expect.poll(() => requested.some((u) => u.endsWith("/epa/sst/wkt/al-mob.json"))).toBe(true);
    await expect(win.getByRole("button", { name: "Outline on map" })).toHaveAttribute("aria-pressed", "true");
    // The estuary layer was added to the map by picking from the list.
    expect((await state(page)).layers.map((l) => l.id)).toContain("tk-epa-estuaries");
  });

  test("the graph window is sized from app.json, draggable, reused, and Esc closes it", async ({
    page,
    isMobile,
  }) => {
    await mockToolkit(page);
    await openApp(page);
    const panel = await openToolkit(page);
    await panel.getByLabel("Choose a toolkit module").selectOption("estuaries");
    const select = panel.locator("#tk-record");
    await select.focus();
    await select.selectOption("al-mob");
    const win = chartWin(page);
    const dialog = win.getByRole("dialog");
    await expect(dialog).toBeVisible();
    if (isMobile) {
      // Bottom sheet on phones: full width, no dragging.
      const box = await dialog.boundingBox();
      expect(box!.width).toBeGreaterThan((page.viewportSize()?.width ?? 0) - 2);
    } else {
      const spec = await page.evaluate(
        () =>
          (
            window as unknown as {
              __cw: {
                config: { app: { ui: { windows: Record<string, { width: number; height: number }> } } };
              };
            }
          ).__cw.config.app.ui.windows.toolkitchart!,
      );
      const before = (await dialog.boundingBox())!;
      expect(Math.round(before.width)).toBe(spec.width);
      expect(Math.round(before.height)).toBe(spec.height);
      // The chart fills the window's width, and follows a resize.
      const svgW = async () => (await win.locator("cw-series-chart svg").boundingBox())!.width;
      expect(await svgW()).toBeGreaterThan(before.width - 60);
      // Drag by the title bar.
      const title = dialog.getByRole("heading", { name: "Mobile Bay, AL" });
      const t = (await title.boundingBox())!;
      await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
      await page.mouse.down();
      await page.mouse.move(t.x + t.width / 2 - 150, t.y + t.height / 2 + 60, { steps: 5 });
      await page.mouse.up();
      const after = (await dialog.boundingBox())!;
      expect(Math.round(before.x - after.x)).toBe(150);
      expect(Math.round(after.y - before.y)).toBe(60);
      // Resize with Alt+arrows on the title: the chart narrows with it.
      await title.focus();
      for (let i = 0; i < 4; i++) await page.keyboard.press("Alt+Shift+ArrowLeft");
      await expect
        .poll(async () => Math.round((await dialog.boundingBox())!.width))
        .toBeLessThan(spec.width - 100);
      await expect.poll(async () => (await svgW()) < before.width - 100).toBe(true);
    }
    // Choosing another record reuses the same window with a new title.
    await select.selectOption("ca-mon");
    await expect(win).toHaveCount(1);
    await expect(win.getByRole("dialog", { name: "Monterey Bay, CA" })).toBeVisible();
    // Esc closes it; the selection stays and focus returns to the list.
    await win.getByRole("button", { name: "Trend line" }).focus();
    await page.keyboard.press("Escape");
    await expect(win).toHaveCount(0);
    await expect(select).toHaveValue("ca-mon");
    await expect(select).toBeFocused();
    // The panel can bring it back.
    await panel.getByRole("button", { name: "Show graphs" }).click();
    await expect(win.getByRole("dialog", { name: "Monterey Bay, CA" })).toBeVisible();
  });

  test("clicking an estuary on the map opens its graph window", async ({ page }) => {
    await mockToolkit(page);
    await openApp(page, "?l=tk-epa-estuaries");
    await page.waitForFunction(() =>
      (
        window as unknown as { __cw: { map: { dataGroup: import("ol/layer/Group").default } } }
      ).__cw.map.dataGroup
        .getLayers()
        .getArray()
        .some((l) => (l as import("ol/layer/Vector").default).getSource?.()?.getFeatures?.().length === 2),
    );
    await clickOnMap(page, -87.979, 30.436);
    const chart = chartWin(page).locator("cw-series-chart");
    await expect(chart.getByRole("heading", { name: "Annual mean SST for Mobile Bay, AL" })).toBeVisible();
  });

  test("Cape Cod Ponds: legend of classes from config, and the pond graph", async ({ page }) => {
    await mockToolkit(page);
    await openApp(page);
    const panel = await openToolkit(page);
    await panel.getByLabel("Choose a toolkit module").selectOption("ponds");
    for (const label of ["Totally Unsuitable", "Unsuitable", "Marginal", "Suitable", "Eminently suitable"])
      await expect(panel.locator(".legend").getByText(label, { exact: true })).toBeVisible();
    await panel.locator("#tk-record").selectOption("BA-391");
    const win = chartWin(page);
    await expect(
      win
        .locator("cw-series-chart")
        .getByRole("heading", { name: "Annual mean SDD for Mill Pond, Barnstable" }),
    ).toBeVisible();
    // No trend button for ponds (the original has none).
    await expect(win.getByRole("button", { name: "Trend line" })).toHaveCount(0);
    await win.getByRole("button", { name: "Monthly" }).click();
    await expect(win.locator("cw-series-chart svg circle.dot")).toHaveCount(1);
  });

  test("GIS Services and TurtleWatch show their links", async ({ page }) => {
    await mockToolkit(page);
    await openApp(page);
    const panel = await openToolkit(page);
    await panel.getByLabel("Choose a toolkit module").selectOption("gis");
    for (const [name, href] of [
      ["NOAA NCEI", "https://gis.ngdc.noaa.gov/arcgis/rest/services/"],
      ["NOAA NWS Reference", "https://mapservices.weather.noaa.gov/static/rest/services/"],
      ["EPA EnviroMapper", "https://geopub.epa.gov/arcgis/rest/services"],
      ["NOAA Response Imagery", "https://disasters.geoplatform.gov/image/rest/services"],
      ["USGS National Map (hydro)", "https://hydro.nationalmap.gov/arcgis/rest/services"],
    ] as const) {
      const a = panel.getByRole("link", { name: new RegExp(`^${name.replace(/[()]/g, "\\$&")}`) });
      await expect(a).toHaveAttribute("href", href);
      await expect(a).toHaveAttribute("target", "_blank");
    }
    await panel.getByLabel("Choose a toolkit module").selectOption("turtlewatch");
    await expect(panel.getByRole("link", { name: /^NOAA TurtleWatch/ })).toHaveAttribute(
      "href",
      "https://oceanwatch.pifsc.noaa.gov/turtlewatch.html",
    );
    await panel.getByLabel("TurtleWatch Zone SST (1985-present)").check();
    expect((await state(page)).layers.map((l) => l.id)).toContain("turtle-watch");
  });

  test("without the snapshot, the graph says so and links to the source file", async ({ page }) => {
    await mockToolkit(page);
    await page.route("**/snapshots/epa-series.json", (r) => r.fulfill({ status: 404, body: "" }));
    await openApp(page);
    const panel = await openToolkit(page);
    await panel.getByLabel("Choose a toolkit module").selectOption("estuaries");
    await panel.locator("#tk-record").selectOption("al-mob");
    const win = chartWin(page);
    await expect(win.getByText(/graph data for this estuary is not available/)).toBeVisible();
    await expect(win.getByRole("link", { name: /source CSV file/ })).toHaveAttribute(
      "href",
      /EPA_estuary_SST_all\.csv$/,
    );
  });

  test("has no serious accessibility violations in the points and links modules", async ({ page }) => {
    await mockToolkit(page);
    await openApp(page);
    const panel = await openToolkit(page);
    await panel.getByLabel("Choose a toolkit module").selectOption("estuaries");
    await panel.locator("#tk-record").selectOption("al-mob");
    await chartWin(page).getByRole("button", { name: "Trend line" }).click();
    await expect(chartWin(page).locator("cw-series-chart svg")).toBeVisible();
    const run = async () => {
      const r = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      return r.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ")).join(" | "));
    };
    expect(await run()).toEqual([]);
    await panel.getByLabel("Choose a toolkit module").selectOption("ponds");
    expect(await run()).toEqual([]);
    await panel.getByLabel("Choose a toolkit module").selectOption("gis");
    expect(await run()).toEqual([]);
  });

  test("the module picker and graphs work by keyboard and fit a phone screen", async ({ page, isMobile }) => {
    await mockToolkit(page);
    await openApp(page);
    const panel = await openToolkit(page);
    await panel.getByLabel("Choose a toolkit module").selectOption("estuaries");
    await panel.locator("#tk-record").selectOption("ca-mon");
    const win = chartWin(page);
    await win.getByRole("button", { name: "Monthly" }).focus();
    await page.keyboard.press("Enter");
    await expect(
      win.locator("cw-series-chart").getByRole("heading", { name: /Monthly mean SST for Monterey Bay/ }),
    ).toBeVisible();
    const box = await win.locator("cw-series-chart svg").boundingBox();
    const vw = page.viewportSize()?.width ?? 0;
    expect(box && box.x + box.width <= vw + 1).toBe(true);
    if (isMobile) expect(vw).toBeLessThanOrEqual(640);
    const overflow = await panel.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(overflow).toBe(false);
  });
});
