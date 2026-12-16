import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openApp } from "./helpers";

// Feature sections of the point popup: a KML placemark with a hostile description, an ArcGIS point layer asked
// for its features at the click, and a gridded layer in the same box. Every NOAA host is stubbed.
const tile = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));
const erddapPage = readFileSync(new URL("./fixtures/erddap-point.htmlTable.html", import.meta.url));
const VIEW = "?v=-70,38,5&d=2026-12-10";

const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
<Style id="s"><PolyStyle><color>800000ff</color><fill>1</fill></PolyStyle></Style>
<Placemark id="p1"><name>Alpha</name><styleUrl>#s</styleUrl><description><![CDATA[<html><head><meta http-equiv="x"></head><body onload="window.__pwned=1">
<table style="width:1px"><tr><td>Name</td><td>Safe <b>bold</b></td></tr></table>
<script>window.__pwned = 1</script>
<img src="https://img.test/thumb.png" onerror="window.__pwned=1" width="900">
<img src="https://img.test/plus_dl.png" alt="Add to cart">
<a href="javascript:window.__pwned=1">js link</a>
<a href="http://docs.test/file.docx" onclick="window.__pwned=1" target="_self">doc link</a>
<svg><script>window.__pwned=1</script></svg><iframe src="https://evil.test"></iframe>
</body></html>]]></description>
<Polygon><outerBoundaryIs><LinearRing><coordinates>-80,30,0 -60,30,0 -60,45,0 -80,45,0 -80,30,0</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
</Document></kml>`;

async function stubKml(page: Page) {
  await page.route("**/VIIRS_regions2.kml", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/vnd.google-earth.kml+xml",
      headers: { "access-control-allow-origin": "*" },
      body: kml,
    }),
  );
  await page.route("**/img.test/**", (r) => r.fulfill({ status: 404, body: "" }));
}

const GAUGE = {
  features: [
    {
      attributes: {
        OBJECTID: 7,
        site_no: "05078520",
        site_name: "CYR CREEK NEAR MARCOUX CORNERS, MN",
        da_sqkm: 1234.5,
      },
    },
  ],
};

async function stubGauges(page: Page, features = GAUGE.features) {
  const cors = { "access-control-allow-origin": "*" };
  await page.route("**/USGS_Stream_Gauges/MapServer/export**", (r) =>
    r.fulfill({ status: 200, contentType: "image/png", headers: cors, body: tile }),
  );
  await page.route("**/USGS_Stream_Gauges/MapServer/0/query**", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      headers: cors,
      body: JSON.stringify({ features }),
    }),
  );
  await page.route("**/waterservices.usgs.gov/nwis/iv/**", (r) => {
    const t = new Date(Date.now() - 3_600_000).toISOString();
    const series = (code: string, name: string, unit: string, v: string) => ({
      variable: {
        variableCode: [{ value: code }],
        variableName: name,
        unit: { unitCode: unit },
        noDataValue: -999999,
      },
      values: [{ value: [{ value: v, dateTime: t }] }],
    });
    return r.fulfill({
      status: 200,
      contentType: "application/json",
      headers: cors,
      body: JSON.stringify({
        value: { timeSeries: [series("00060", "Streamflow, ft&#179;/s", "ft3/s", "1230.00")] },
      }),
    });
  });
}

async function stubErddap(page: Page) {
  await page
    .context()
    .route("**/erddap/griddap/*.htmlTable*", (r) =>
      r.fulfill({ status: 200, contentType: "text/html", body: erddapPage }),
    );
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

test.describe("feature popups", () => {
  test("a KML placemark shows its sanitised description; nothing in it runs", async ({ page }) => {
    await stubKml(page);
    await openApp(page, `${VIEW}&l=ref-regions`);
    await clickMapCentre(page);
    const popup = popupOf(page);
    await expect(popup).toBeVisible();
    await expect(popup.locator("li[data-kind=feature]")).toHaveCount(1);
    await expect(popup).toContainText("VIIRS sector Alpha");
    const desc = popup.locator(".desc");
    await expect(desc).toContainText("Safe bold");
    await expect(desc.locator("b")).toHaveText("bold");
    for (const bad of ["script", "svg", "iframe", "[onclick]", "[onerror]", "[onload]", "[style]"])
      await expect(desc.locator(bad)).toHaveCount(0);
    // javascript: has no href; the http link is https, new tab, no opener; Add-to-cart image is gone.
    await expect(desc.locator("a:not([href])")).toHaveCount(1);
    const doc = desc.locator("a[href]");
    await expect(doc).toHaveAttribute("href", "https://docs.test/file.docx");
    await expect(doc).toHaveAttribute("target", "_blank");
    await expect(doc).toHaveAttribute("rel", "noopener noreferrer");
    await expect(desc.locator("img[src*=plus_dl]")).toHaveCount(0);
    // The thumbnail 404s and is hidden rather than shown broken.
    const img = desc.locator("img");
    await expect(img).toHaveAttribute("loading", "lazy");
    await expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
    await expect(img).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    expect(await axe(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
  });

  test("the sanitiser is not loaded until a description needs it", async ({ page }) => {
    const files: string[] = [];
    page.on("request", (r) => files.push(r.url()));
    await stubKml(page);
    await openApp(page, `${VIEW}&l=ref-regions`);
    expect(files.some((u) => /purify/i.test(u))).toBe(false);
    await clickMapCentre(page);
    await expect(popupOf(page).locator(".desc")).toBeVisible();
    expect(files.some((u) => /purify/i.test(u))).toBe(true);
  });

  test("a gauge layer is asked for its features: fields, live reading and a site link", async ({ page }) => {
    await stubGauges(page);
    await openApp(page, `${VIEW}&l=tk-usgs-gauges`);
    await clickMapCentre(page);
    const popup = popupOf(page);
    await expect(popup).toContainText("CYR CREEK NEAR MARCOUX CORNERS, MN");
    await expect(popup).toContainText("05078520");
    await expect(popup).toContainText("1,234.5");
    await expect(popup.locator(".live")).toContainText(/Latest: 1,230 ft³\/s · \w{3} \d+, \d\d:\d\d UTC/);
    const link = popup.getByRole("link", { name: /^USGS site page/ });
    await expect(link).toHaveAttribute("href", "https://waterdata.usgs.gov/monitoring-location/05078520/");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(await axe(page)).toEqual([]);
  });

  test("a failed live reading leaves the line out; a click with no gauge nearby opens nothing", async ({
    page,
  }) => {
    await stubGauges(page);
    await page.unroute("**/waterservices.usgs.gov/nwis/iv/**");
    await page.route("**/waterservices.usgs.gov/nwis/iv/**", (r) => r.fulfill({ status: 500, body: "" }));
    await openApp(page, `${VIEW}&l=tk-usgs-gauges`);
    await clickMapCentre(page);
    const popup = popupOf(page);
    await expect(popup).toContainText("CYR CREEK");
    await expect(popup.locator(".live")).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.unroute("**/USGS_Stream_Gauges/MapServer/0/query**");
    await page.route("**/USGS_Stream_Gauges/MapServer/0/query**", (r) =>
      r.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: '{"features":[]}',
      }),
    );
    await clickMapCentre(page);
    await page.waitForTimeout(600);
    await expect(popup).toHaveCount(0);
  });

  test("a gridded row and a feature section share one popup, top layer first", async ({ page }) => {
    await stubErddap(page);
    await stubKml(page);
    await openApp(page, `${VIEW}&l=ghrsst-blended-ospo&l=ref-regions`);
    await clickMapCentre(page);
    const popup = popupOf(page);
    await expect(popup.locator("li")).toHaveCount(2);
    await expect(popup.locator("li").first()).toHaveAttribute("data-kind", "feature");
    await expect(popup.locator("li").last()).toContainText("GHRSST");
    await expect(popup.locator("iframe")).toHaveCount(1);
  });
});
