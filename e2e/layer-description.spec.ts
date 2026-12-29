import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { mockJsonp, openApp } from "./helpers";

// The layer description: the service in use, a replacement's own words, and coverage. Nothing here calls a
// real server: descriptions and ERDDAP are answered by the test.
const TITLE = "Blended 5km Night (2016-present)";
const QUERY = "?l=ghrsst-blended-ospo&d=2026-12-10";
const DESCRIPTION = "https://worldview.earthdata.nasa.gov/config/metadata/layers/test/layer.html";
const cors = { "access-control-allow-origin": "*" };
const fixture = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
const notFound = fixture("../src/services/fixtures/description-worldview-notfound.html");

async function mockErddap(page: Page) {
  await page
    .context()
    .route("**/erddap/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<title>ERDDAP stub</title>" }),
    );
}

/** Give the layer a replacement service (in memory; the config files are untouched). */
async function addFallback(page: Page) {
  await page.route("**/config/layers/gridded.json", async (route) => {
    const response = await route.fetch();
    const file = (await response.json()) as {
      layers: { id: string; source: unknown; fallbacks?: unknown[] }[];
    };
    const layer = file.layers.find((l) => l.id === "ghrsst-blended-ospo")!;
    layer.fallbacks = [
      {
        service: "nasa-gibs",
        source: layer.source,
        product: "GHRSST L4 MUR",
        differs: "A finer analysis from another team.",
        url: "https://example.test/mur",
        description: { format: "worldview-html", url: DESCRIPTION },
      },
    ];
    await route.fulfill({ response, json: file });
  });
}

const switchToFallback = (page: Page) =>
  page.evaluate(() => {
    const cw = (window as unknown as { __cw: import("../src/ui/context").AppContext }).__cw;
    cw.active.set(cw.store.get().layers[0]!.uid, { index: 1, status: "ok" });
  });

async function openDescription(page: Page) {
  const rail = page.locator('cw-app [data-panel="layers"]');
  if ((await rail.getAttribute("aria-expanded")) !== "true") await rail.click(); // phones start closed
  await page
    .locator("cw-layers-panel")
    .getByRole("button", { name: `Layer description: ${TITLE}`, exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: TITLE });
  await expect(dialog).toBeVisible();
  return dialog;
}

const coverage = {
  columnNames: [
    "datasetID",
    "minTime",
    "maxTime",
    "minLongitude",
    "maxLongitude",
    "minLatitude",
    "maxLatitude",
  ],
  rows: [["x", "2002-09-01T12:00:00Z", "2026-12-26T12:00:00Z", -179.975, 179.975, -89.975, 89.975]],
};

const seriousAxe = async (page: Page) => {
  const axe = await new AxeBuilder({ page }).include("cw-info-dialog").analyze();
  return axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
};

test("shows the service in use and a coverage table that hugs its content, in both themes", async ({
  page,
}) => {
  await mockErddap(page);
  const asked = await mockJsonp(page, () => coverage);
  await openApp(page, QUERY);
  const dialog = await openDescription(page);
  await expect(dialog.getByRole("link", { name: /CoastWatch THREDDS data server/ })).toBeVisible();
  const table = dialog.getByRole("table", { name: "Coverage in ERDDAP" });
  await expect(table.locator("tbody th")).toHaveText(["Time (UTC)", "Longitude", "Latitude"]);
  await expect(table.locator("tbody tr").first().locator("td")).toHaveText([
    "1 Sep 2002, 12:00",
    "26 Dec 2026, 12:00",
  ]);
  await expect(table.locator("tbody tr").nth(1).locator("td")).toHaveText(["179.975°W", "179.975°E"]);
  expect(asked[0]).toContain("/erddap/tabledap/allDatasets.json?datasetID,minTime");
  await expect(dialog.getByRole("link", { name: /Open the coverage table in ERDDAP/ })).toBeVisible();
  const width = (await table.boundingBox())!.width;
  const body = (await dialog.locator("#info-body").boundingBox())!.width;
  expect(width).toBeLessThanOrEqual(body - 32);
  if (body > 500) expect(width).toBeLessThan(body - 100);
  const overflow = await dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await seriousAxe(page), colorScheme).toEqual([]);
  }
  // Read once per session.
  await page.keyboard.press("Escape");
  await openDescription(page);
  await expect(table).toBeVisible();
  expect(asked).toHaveLength(1);
});

test("says so when ERDDAP's coverage cannot be read", async ({ page }) => {
  await mockErddap(page);
  await mockJsonp(page, () => null);
  await openApp(page, QUERY);
  const dialog = await openDescription(page);
  await expect(dialog.getByRole("status").filter({ hasText: "could not be read" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: /Open the coverage table in ERDDAP/ })).toBeVisible();
});

test("follows a switch to a replacement and shows its sanitised description", async ({ page }) => {
  await mockErddap(page);
  await addFallback(page);
  await page.route(DESCRIPTION, (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: cors,
      body: '<p>Made from <a href="other.html">many sensors</a>.<img src="x" onerror="window.__pwned=1"><script>window.__pwned=1</script></p><table width="100%"><tr><th>Band</th><td>11 um</td></tr></table>',
    }),
  );
  await openApp(page, QUERY);
  const dialog = await openDescription(page);
  await switchToFallback(page);
  await expect(dialog.locator("[data-role=via]")).toContainText("NASA GIBS");
  await expect(dialog.getByText("A finer analysis from another team.")).toBeVisible();
  await expect(dialog.getByRole("link", { name: /GHRSST L4 MUR/ })).toBeVisible();
  await expect(dialog.getByRole("status").filter({ hasText: "could not draw this date" })).toContainText(
    "CoastWatch THREDDS",
  );
  await expect(dialog.locator("[data-role=credit]")).toContainText("Global Imagery Browse Services");
  await expect(dialog.getByRole("heading", { name: "Description from NASA GIBS" })).toBeVisible();
  const link = dialog.getByRole("link", { name: "many sensors" });
  await expect(link).toHaveAttribute("href", new URL("other.html", DESCRIPTION).href);
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  const about = dialog.locator("[data-role=about] .about");
  const inner = about.locator("table");
  await expect(inner).toHaveCSS("border-top-width", "1px");
  expect((await inner.boundingBox())!.width).toBeLessThan((await about.boundingBox())!.width);
  await expect(dialog.locator("[data-role=about] script, [data-role=about] [onerror]")).toHaveCount(0);
  expect(await page.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined();
  await expect(dialog.locator("cw-erddap-coverage")).toHaveCount(0);
});

test("a 'Page not found' answer leaves only the source link", async ({ page }) => {
  await mockErddap(page);
  await addFallback(page);
  await page.route(DESCRIPTION, (route) =>
    route.fulfill({ contentType: "text/html", headers: cors, body: notFound }),
  );
  await openApp(page, QUERY);
  const dialog = await openDescription(page);
  await switchToFallback(page);
  await expect(dialog.getByText("The description could not be loaded.")).toBeVisible();
  await expect(dialog.getByRole("link", { name: /Source of this description/ })).toBeVisible();
  await expect(dialog.getByText("Page not found")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});
