import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { mockJsonp, openApp, sstPoint } from "./helpers";
import { makePng } from "./png";

// The point popup's value tables. Every server is answered by the test: ERDDAP by JSONP, Copernicus Marine
// by GetFeatureInfo, GIBS by a one-colour tile and its colour map.
const sstTile = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));
const SHORT = "GHRSST-Blended Night OSPO";
const QUERY = "?v=-68,38,5&d=2026-12-10&l=ghrsst-blended-ospo";
const TWO = `${QUERY}&l=seascapes8`;
const cors = { "access-control-allow-origin": "*" };
const xml = `<ColorMaps><ColorMap><Entries>
<ColorMapEntry rgb="10,200,30" transparent="false" value="[20.00,20.15)"/>
<ColorMapEntry rgb="200,0,0" transparent="false" value="[20.15,20.30)"/>
</Entries></ColorMap></ColorMaps>`;

async function mockServices(page: Page) {
  const tile = makePng(256, () => [10, 200, 30, 255]);
  await page.route("**/gibs.earthdata.nasa.gov/colormaps/**", (r) =>
    r.fulfill({ headers: cors, contentType: "text/xml", body: xml }),
  );
  await page.route("**/gibs.earthdata.nasa.gov/wmts/**", (r) =>
    r.fulfill({ headers: cors, contentType: "image/png", body: tile }),
  );
  await page.route("**/wmts.marine.copernicus.eu/**", (r) =>
    r.request().url().includes("GetFeatureInfo")
      ? r.fulfill({ headers: cors, json: { features: [{ properties: { value: 295.4 } }] } })
      : r.fulfill({ status: 400, headers: cors, body: "" }),
  );
  await page.route("**/cwcgom.aoml.noaa.gov/thredds/**", (r) =>
    r.fulfill({ contentType: "image/png", body: sstTile }),
  );
  await page.route("**/snapshots/erddap.json", (r) => r.fulfill({ status: 404, body: "" }));
}

async function clickMapCentre(page: Page) {
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

const popupOf = (page: Page) => page.getByRole("dialog", { name: /Details at/ });

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

type Cw = import("../src/ui/context").AppContext;

/** Hide or remove the layer with this id, as the layer list would. */
const changeLayer = (page: Page, id: string, how: "remove" | "hide") =>
  page.evaluate(
    ([id, how]) => {
      const { store } = (window as unknown as { __cw: Cw }).__cw;
      store.update((s) => ({
        ...s,
        layers:
          how === "remove"
            ? s.layers.filter((l) => l.id !== id)
            : s.layers.map((l) => (l.id === id ? { ...l, visible: false } : l)),
      }));
    },
    [id, how] as const,
  );

const markers = (page: Page) =>
  page.evaluate(() => {
    const { map } = (window as unknown as { __cw: Cw }).__cw.map;
    const layer = map
      .getLayers()
      .getArray()
      .find((l) => l.get("role") === "point-marker") as import("ol/layer/Vector").default;
    return layer.getSource()!.getFeatures().length;
  });

test("one row per source with its value; the one on the map is marked and followed", async ({ page }) => {
  await mockServices(page);
  const urls = await mockJsonp(page, () => sstPoint(296.12));
  await openApp(page, QUERY);
  await clickMapCentre(page);
  const popup = popupOf(page);
  const table = popup.getByRole("table", { name: `${SHORT}, 2026-12-10` });
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(4);
  await expect(table.getByRole("columnheader")).toHaveText(["Source", "Value"]);
  await expect(rows.nth(0).locator("th")).toContainText("Original product");
  await expect(rows.nth(0).locator("td")).toContainText("296.1");
  await expect(rows.nth(0).locator("td")).toContainText("(kelvin)");
  await expect(rows.nth(1).locator("th")).toContainText("NASA GIBS");
  await expect(rows.nth(1).locator("td")).toContainText("about 293.2");
  await expect(rows.nth(1).locator("td")).toContainText("(293.15 to 293.3)");
  await expect(rows.nth(2).locator("th")).toContainText("Copernicus Marine");
  await expect(rows.nth(2).locator("th")).toContainText("near real time");
  await expect(rows.nth(3).locator("th")).toContainText("reprocessed");
  await expect(rows.nth(3).locator("td")).toContainText("295.4");
  expect(decodeURIComponent(urls[0]!)).toContain(
    "noaacwBLENDEDsstDaily.json?analysed_sst[(2026-12-10T12:00:00Z)",
  );

  await expect(rows.nth(0).locator(".on-map")).toHaveText("On the map");
  await expect(table.locator(".on-map")).toHaveCount(1);
  await page.evaluate(() => {
    const cw = (window as unknown as { __cw: Cw }).__cw;
    cw.active.set(cw.store.get().layers[0]!.uid, { index: 2, status: "ok" });
  });
  await expect(rows.nth(2).locator(".on-map")).toHaveText("On the map");
  await expect(table.locator(".on-map")).toHaveCount(1);
  await expect(popup.getByRole("link", { name: `Open value in ERDDAP: ${SHORT}` })).toHaveAttribute(
    "href",
    /noaacwBLENDEDsstDaily\.htmlTable\?/,
  );
});

test("opens at once; ERDDAP's script runs only in a sandbox without the app's origin", async ({ page }) => {
  await mockServices(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/erddap\/.*\.jsonp=/, async (route) => {
    await held;
    await route.fulfill({
      contentType: "application/javascript",
      // Were this run in the app, it could reach the page. In the sandbox it can't.
      body: `try{parent.__pwned=1}catch(e){};cwjsonp(${JSON.stringify({ table: sstPoint(296.12) })})`,
    });
  });
  await openApp(page, QUERY);
  await clickMapCentre(page);
  const cell = popupOf(page).locator("tbody tr").first().locator("td");
  await expect(cell).toHaveText("Loading…");
  const frame = page.locator("iframe[data-erddap-request]");
  await expect(frame).toHaveAttribute("sandbox", "allow-scripts");
  expect(await frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
  expect(await frame.getAttribute("srcdoc")).toContain("default-src 'none'");
  release();
  await expect(cell).toContainText("296.1");
  await expect(frame).toHaveCount(0);
  expect(await page.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined();
});

test("°C and °F convert the numbers, and the choice stays for the next click", async ({ page }) => {
  await mockServices(page);
  await mockJsonp(page, () => sstPoint(296.15));
  await openApp(page, QUERY);
  await clickMapCentre(page);
  const popup = popupOf(page);
  const rows = popup.locator("tbody tr");
  await expect(rows.nth(0).locator(".value")).toHaveText("296.1");
  const unit = popup.getByRole("group", { name: "Temperature unit" });
  await expect(unit.getByRole("button", { name: /kelvin/ })).toHaveAttribute("aria-pressed", "true");
  await unit.getByRole("button", { name: /Celsius/ }).click();
  await expect(rows.nth(0).locator(".value")).toHaveText("23");
  await expect(rows.nth(1).locator(".value")).toHaveText("about 20.08");
  await expect(rows.nth(0).locator("td")).toContainText("(degrees Celsius)");
  await unit.getByRole("button", { name: /Fahrenheit/ }).click();
  await expect(rows.nth(0).locator(".value")).toHaveText("73.4");
  await expect(rows.nth(1).locator("td")).toContainText("(68 to 68.27)");
  await popup.getByRole("button", { name: "Close point values" }).click();
  await clickMapCentre(page);
  await expect(popupOf(page).locator("tbody tr").nth(0).locator(".value")).toHaveText("73.4");
});

test("layers in different units leave the unit switch unset until one is picked", async ({ page }) => {
  await mockServices(page);
  await page.route(/pae-paha\.pacioos/, (r) => r.abort());
  await mockJsonp(page, (u) => (u.includes("noaacwBLENDEDsstDaily") ? sstPoint(296.15) : null));
  await openApp(page, `${QUERY}&l=crwsst`);
  await clickMapCentre(page);
  const popup = popupOf(page);
  await expect(popup.locator("li")).toHaveCount(2);
  const unit = popup.getByRole("group", { name: "Temperature unit" });
  await expect(unit.locator('[aria-pressed="false"]')).toHaveCount(3);
  await unit.getByRole("button", { name: /Celsius/ }).click();
  await expect(unit.locator('[aria-pressed="true"]')).toHaveText(/°C/);
  await expect(popup.locator("li").filter({ hasText: SHORT }).locator(".value").first()).toHaveText("23");
});

test("layers are divided; a removed or hidden layer takes its block, the last one the popup", async ({
  page,
}) => {
  await mockServices(page);
  await mockJsonp(page, () => sstPoint(296.15));
  await openApp(page, TWO);
  await clickMapCentre(page);
  const popup = popupOf(page);
  const blocks = popup.locator("li");
  await expect(blocks).toHaveCount(2);
  const border = await blocks.nth(1).evaluate((e) => parseFloat(getComputedStyle(e).borderTopWidth));
  expect(border).toBeGreaterThanOrEqual(3);
  expect(await markers(page)).toBe(1);

  await changeLayer(page, "seascapes8", "remove");
  await expect(blocks).toHaveCount(1);
  await expect(blocks).toContainText(SHORT);
  await changeLayer(page, "ghrsst-blended-ospo", "hide");
  await expect(popup).toHaveCount(0);
  expect(await markers(page)).toBe(0);
});

test("a lagging ERDDAP is asked for its newest date and the value says so", async ({ page }) => {
  await mockServices(page);
  await page.route("**/snapshots/erddap.json", (r) =>
    r.fulfill({
      json: {
        generated: "2026-12-15T00:00:00Z",
        datasets: { noaacwBLENDEDsstDaily: { maxTime: "2026-12-08T12:00:00Z", timeSpacing: 86400 } },
      },
    }),
  );
  const urls = await mockJsonp(page, () => sstPoint(290.5));
  await openApp(page, QUERY);
  await clickMapCentre(page);
  const popup = popupOf(page);
  await expect(popup.locator("tbody tr").first().locator("td")).toContainText("on Dec 8");
  expect(decodeURIComponent(urls[0]!)).toContain("(2026-12-08T12:00:00Z)");
  await expect(popup).toContainText("ERDDAP has this product up to Dec 8.");
});

test("no data and no answer are told apart", async ({ page }) => {
  await mockServices(page);
  await mockJsonp(page, (u) => (u.includes("noaacwBLENDEDsstDaily") ? sstPoint(null) : null));
  await openApp(page, TWO);
  await clickMapCentre(page);
  const popup = popupOf(page);
  const own = popup
    .getByRole("table", { name: `${SHORT}, 2026-12-10` })
    .locator("tbody tr")
    .first();
  await expect(own.locator("td")).toHaveText("No data here");
  await expect(popup.locator("li").filter({ hasNotText: SHORT }).locator("td .err")).toContainText(
    "Could not read",
  );
});

test("fits a 320px screen without sideways scrolling; axe is clean in both themes", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await mockServices(page);
  await mockJsonp(page, () => sstPoint(296.15));
  await openApp(page, TWO);
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3);
  const popup = popupOf(page);
  await expect(popup.locator(".value").first()).toBeVisible();
  expect(await popup.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await axe(page), colorScheme).toEqual([]);
  }
});
