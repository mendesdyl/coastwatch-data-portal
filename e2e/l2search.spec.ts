import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openApp } from "./helpers";
import { routeCgi } from "./float-helpers";

const thumb = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));
const QUERY = "?v=-68,38,5&d=2026-12-10";
const KML = `<?xml version="1.0"?><kml><Document><Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>-73.06,39.869 -70.257,35.204 -36.23,40.322 -36.462,45.371 -73.06,39.869</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>`;

/** A hand-written fragment shaped like the CGI's answer, with `n` granules. */
function fragment(n: number): string {
  const blocks = Array.from({ length: n }, (_, i) => {
    const id = 5000 + i;
    const day = String(1 + (i % 9)).padStart(2, "0");
    return `<div class="returns">
 2026-12-${day} (3${day}) 10:${String(i).padStart(2, "0")}:00&nbsp;--&nbsp;<a href="#searchbox" onClick="javascript:drawKML(${id})">Show spatial extent</a><br />
 <a class="group2" href="https://www.star.nesdis.noaa.gov/data/p${i}.png"><img src="https://www.star.nesdis.noaa.gov/data/tp${i}.png"></a><br />
 NOAA-20
 <a class="group2" href="https://www.star.nesdis.noaa.gov/data/p${i}.png">PNG</a>
 <a href="https://coastwatch.noaa.gov/data/g${i}.nc">NetCDF</a><span class="hide">https://coastwatch.noaa.gov/data/g${i}.nc</span>
 </div>`;
  });
  return `<button class="wgt">FTP List</button>${blocks.join("\n")}`;
}

async function spyOpen(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __opened: { url: string; features: string }[] };
    w.__opened = [];
    window.open = ((u: string, _t?: string, f?: string) => {
      w.__opened.push({ url: String(u), features: f ?? "" });
      return null;
    }) as typeof window.open;
  });
}
const opened = (page: Page) =>
  page.evaluate(() => (window as unknown as { __opened: { url: string; features: string }[] }).__opened);

/** Turn the relay on (app.json is static, so patch it in flight) and answer it with fixtures. */
async function mockRelay(page: Page, granules = 15) {
  const requested: string[] = [];
  await page.route("**/config/app.json", async (route) => {
    const res = await route.fetch();
    const app = await res.json();
    app.relay.url = "https://relay.test/";
    await route.fulfill({ response: res, json: app });
  });
  await page.route("https://relay.test/**", (route) => {
    const target = new URL(route.request().url()).searchParams.get("url") ?? "";
    requested.push(target);
    const kml = target.includes("cwn_L2_kml.cgi");
    return route.fulfill({
      status: 200,
      contentType: kml ? "application/xml" : "text/html",
      headers: { "access-control-allow-origin": "*" },
      body: kml ? KML : fragment(granules),
    });
  });
  await page.route("**/www.star.nesdis.noaa.gov/data/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: thumb }),
  );
  return requested;
}

async function openPanel(page: Page) {
  const btn = page.getByRole("button", { name: "Level-1/2 search" });
  if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
  return page.locator("cw-l2-panel");
}

async function fillQuery(panel: ReturnType<Page["locator"]>) {
  await panel.getByLabel("Longitude").fill("-70.5");
  await panel.getByLabel("Latitude").fill("40.2");
  await panel.getByLabel("Spacecraft").selectOption({ label: "NOAA-20" });
  await panel.getByRole("radio", { name: "SST" }).check();
}

test.describe("L1/L2 search, no relay", () => {
  test.beforeEach(async ({ page }) => spyOpen(page));

  test("the panel opens with its controls and 17 spacecraft", async ({ page }) => {
    await openApp(page, QUERY);
    const panel = await openPanel(page);
    for (const name of ["Draw point", "Draw polygon", "Reset", "Search"])
      await expect(panel.getByRole("button", { name })).toBeVisible();
    await expect(panel.getByLabel("Spacecraft").locator("option:not([value=''])")).toHaveCount(17);
    // Both dates default to the selected date.
    await expect(panel.getByLabel("From")).toHaveValue("2026-12-10");
    await expect(panel.getByLabel("To")).toHaveValue("2026-12-10");
    await expect(panel.locator("[data-role=no-relay]")).toContainText("movable window");
  });

  test("To follows the date bar's To date (d2=) until the user edits it", async ({ page }) => {
    await openApp(page, `${QUERY}&d2=2026-12-12`);
    const panel = await openPanel(page);
    await expect(panel.getByLabel("From")).toHaveValue("2026-12-10");
    await expect(panel.getByLabel("To")).toHaveValue("2026-12-12");
  });

  test("a typed point and Search show the CGI URL in a window, not a new tab", async ({ page }) => {
    await routeCgi(page);
    await openApp(page, QUERY);
    const panel = await openPanel(page);
    await fillQuery(panel);
    await expect(panel.locator("[data-role=shape]")).toContainText("40.200° N, 70.500° W");
    await panel.getByLabel("From").fill("2026-12-03");
    await panel.getByRole("button", { name: "Search", exact: true }).click();
    const win = page.locator("cw-l2-results");
    await expect(win).toBeVisible();
    await expect(win.locator("iframe")).toHaveAttribute(
      "src",
      "https://coastwatch.noaa.gov/cgi-bin/cwn_L2.cgi?shape=POINT(-70.500 40.200)&offset=0&sensor=VIIRS_nrt&satellite=NOAA-20&product=sst&from_date=2026-12-03&to_date=2026-12-10",
    );
    expect(await opened(page)).toEqual([]);
  });

  test("Search without an area explains what to do and opens nothing", async ({ page }) => {
    await openApp(page, QUERY);
    const panel = await openPanel(page);
    await panel.getByRole("button", { name: "Search", exact: true }).click();
    await expect(panel.getByRole("status")).toContainText("Draw a point or polygon");
    expect(await opened(page)).toEqual([]);
  });

  test("dates: To can't precede From or pass the latest date", async ({ page }) => {
    await openApp(page, QUERY);
    const panel = await openPanel(page);
    await panel.getByLabel("From").fill("2026-12-12");
    await expect(panel.getByLabel("To")).toHaveValue("2026-12-12");
    await panel.getByLabel("To").fill("2099-01-01");
    const to = await panel.getByLabel("To").inputValue();
    expect(to <= new Date().toISOString().slice(0, 10)).toBe(true);
  });

  test("the keyboard alternatives set a polygon from the map view and reset clears it", async ({ page }) => {
    await openApp(page, QUERY);
    const panel = await openPanel(page);
    await panel.getByRole("button", { name: "Polygon from map view" }).click();
    await expect(panel.locator("[data-role=shape]")).toContainText("Polygon, 4 corners");
    const features = () =>
      page.evaluate(() => {
        const { map } = (window as unknown as { __cw: { map: { map: import("ol/Map").default } } }).__cw.map;
        const l = map
          .getLayers()
          .getArray()
          .find((x) => x.get("role") === "l2-shape") as import("ol/layer/Vector").default | undefined;
        return l?.getSource()?.getFeatures().length ?? -1;
      });
    expect(await features()).toBe(1);
    await panel.getByRole("button", { name: "Reset" }).click();
    expect(await features()).toBe(0);
    await expect(panel.locator("[data-role=shape]")).toContainText("No search area");
  });

  test("drawing a point and a polygon on the map works and owns the clicks", async ({ page }) => {
    await openApp(page, QUERY);
    const panel = await openPanel(page);
    const map = page.locator("#map");
    const box = (await map.boundingBox()) ?? { x: 0, y: 0, width: 360, height: 640 };
    const at = (fx: number, fy: number) => ({ position: { x: box.width * fx, y: box.height * fy } });
    await panel.getByRole("button", { name: "Draw point" }).click();
    await map.click(at(0.5, 0.4));
    await expect(panel.locator("[data-role=shape]")).toContainText("Point at");
    await panel.getByRole("button", { name: "Draw polygon" }).click();
    await map.click(at(0.3, 0.3));
    await map.click(at(0.7, 0.3));
    await map.dblclick(at(0.5, 0.6));
    await expect(panel.locator("[data-role=shape]")).toContainText("Polygon");
  });

  test("axe: no serious violations", async ({ page }) => {
    await openApp(page, QUERY);
    const panel = await openPanel(page);
    await panel.getByLabel("Spacecraft").selectOption({ label: "Sentinel-2A" });
    await page.waitForTimeout(600); // the phone sheet fades in; axe must not sample mid-fade
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });
});

test.describe("L1/L2 search, with the relay", () => {
  test.beforeEach(async ({ page }) => spyOpen(page));

  test("results render, paginate, and the footprint layer is added", async ({ page }) => {
    const requested = await mockRelay(page);
    await openApp(page, QUERY);
    const panel = await openPanel(page);
    await expect(panel.locator("[data-role=no-relay]")).toHaveCount(0);
    await fillQuery(panel);
    await panel.getByRole("button", { name: "Search", exact: true }).click();
    const win = page.locator("cw-l2-results");
    const list = win.getByRole("list", { name: "Search results" });
    await expect(list.getByRole("listitem")).toHaveCount(12);
    await expect(win.locator("iframe")).toHaveCount(0);
    expect(requested[0]).toContain(
      "cwn_L2.cgi?shape=POINT(-70.500 40.200)&offset=0&sensor=VIIRS_nrt&satellite=NOAA-20&product=sst",
    );
    await expect(win.getByText("Page 1 of 2 (15 granules)")).toBeVisible();
    const first = list.getByRole("listitem").first();
    await expect(first.getByRole("img")).toBeVisible();
    await expect(first.getByRole("link", { name: /^PNG image/ })).toHaveAttribute(
      "href",
      "https://www.star.nesdis.noaa.gov/data/p0.png",
    );
    await expect(first.getByRole("link", { name: /^NetCDF file/ })).toHaveAttribute(
      "href",
      "https://coastwatch.noaa.gov/data/g0.nc",
    );

    await win.getByRole("button", { name: "Next" }).click();
    await expect(list.getByRole("listitem")).toHaveCount(3);
    await expect(win.getByText("Page 2 of 2")).toBeVisible();
    await win.getByRole("button", { name: "Previous" }).click();
    await expect(list.getByRole("listitem")).toHaveCount(12);

    await first.getByRole("button", { name: /^Show footprint/ }).click();
    await expect(first.getByRole("button", { name: /^Show footprint/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(requested.at(-1)).toBe("https://coastwatch.noaa.gov/cgi-bin/cwn_L2_kml.cgi?dataid=5000");
    const n = await page.evaluate(() => {
      const { map } = (window as unknown as { __cw: { map: { map: import("ol/Map").default } } }).__cw.map;
      const l = map
        .getLayers()
        .getArray()
        .find((x) => x.get("role") === "l2-footprint") as import("ol/layer/Vector").default;
      return l.getSource()?.getFeatures().length;
    });
    expect(n).toBe(1);
    await first.getByRole("button", { name: /^Show footprint/ }).click();
    await expect(first.getByRole("button", { name: /^Show footprint/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  test("the FTP list can be saved", async ({ page }) => {
    await mockRelay(page, 3);
    await openApp(page, QUERY);
    const panel = await openPanel(page);
    await fillQuery(panel);
    await panel.getByRole("button", { name: "Search", exact: true }).click();
    const win = page.locator("cw-l2-results");
    await expect(win.getByRole("button", { name: "Save FTP list" })).toBeVisible();
    const dl = page.waitForEvent("download");
    await win.getByRole("button", { name: "Save FTP list" }).click();
    const d = await dl;
    expect(d.suggestedFilename()).toBe("CoastWatch_files.txt");
    const text = readFileSync((await d.path()) as string, "utf8");
    expect(text).toBe(
      "https://coastwatch.noaa.gov/data/g0.nc\nhttps://coastwatch.noaa.gov/data/g1.nc\nhttps://coastwatch.noaa.gov/data/g2.nc\n",
    );
  });

  test("no matches shows a message", async ({ page }) => {
    await mockRelay(page, 0);
    await openApp(page, QUERY);
    const panel = await openPanel(page);
    await fillQuery(panel);
    await panel.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.locator("cw-l2-results").getByRole("status")).toContainText("No granules matched");
  });

  test("axe on the results", async ({ page }) => {
    await mockRelay(page, 4);
    await openApp(page, QUERY);
    const panel = await openPanel(page);
    await fillQuery(panel);
    await panel.getByRole("button", { name: "Search", exact: true }).click();
    await expect(
      page.locator("cw-l2-results").getByRole("list", { name: "Search results" }).getByRole("listitem"),
    ).toHaveCount(4);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });

  test("on a phone the results stack", async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "phone project only");
    await mockRelay(page, 2);
    await openApp(page, QUERY);
    const panel = await openPanel(page);
    await fillQuery(panel);
    await panel.getByRole("button", { name: "Search", exact: true }).click();
    const item = page
      .locator("cw-l2-results")
      .getByRole("list", { name: "Search results" })
      .getByRole("listitem")
      .first();
    await expect(item).toBeVisible();
    const dir = await item.evaluate((el) => getComputedStyle(el).flexDirection);
    expect(dir).toBe("column");
    const box = await item.boundingBox();
    const vw = page.viewportSize()?.width ?? 0;
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(vw);
  });
});
