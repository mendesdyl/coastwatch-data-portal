// Choosing which provider draws a layer: the "Source" select, the "Fastest source first" switch and their
// URL state. NASA GIBS and THREDDS are answered by fixtures; no live server is asked.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp, openOnTheMap, state } from "./helpers";
import { makePng } from "./png";

const TITLE = "Blended 5km Night (2016-present)";
const QUERY = "?d=2026-12-10&l=ghrsst-blended-ospo";
const cors = { "access-control-allow-origin": "*" };
const tile = makePng(256, () => [10, 200, 30, 255]);
const xml = `<ColorMaps><ColorMap><Entries>
<ColorMapEntry rgb="10,200,30" transparent="false" value="[20.00,20.15)"/>
<ColorMapEntry rgb="200,0,0" transparent="false" value="[20.15,20.30)"/>
</Entries></ColorMap></ColorMaps>`;

/** Returns the GIBS tile requests (live array). */
async function mockGibs(page: Page, status = 200): Promise<string[]> {
  const tiles: string[] = [];
  await page.route("**/gibs.earthdata.nasa.gov/colormaps/**", (r) =>
    r.fulfill({ headers: cors, contentType: "text/xml", body: xml }),
  );
  await page.route("**/gibs.earthdata.nasa.gov/wmts/**", (r) => {
    tiles.push(r.request().url());
    return status === 200
      ? r.fulfill({ headers: cors, contentType: "image/png", body: tile })
      : r.fulfill({ status, headers: cors, body: "" });
  });
  return tiles;
}

async function openLayers(page: Page) {
  const rail = page.locator('cw-app [data-panel="layers"]');
  if ((await rail.getAttribute("aria-expanded")) !== "true") await rail.click(); // phones start closed
  return page.locator("cw-layers-panel");
}

const select = (page: Page) =>
  page.locator("cw-layers-panel .tree").getByRole("combobox", { name: `Source for ${TITLE}` });
const fastest = (page: Page) => page.getByRole("checkbox", { name: "Fastest source first" });
const active = (page: Page) =>
  page.evaluate(() => {
    const cw = (window as unknown as { __cw: import("../src/ui/context").AppContext }).__cw;
    return cw.active.get(cw.store.get().layers[0]!.uid);
  });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
});

test("choosing NASA GIBS draws with it, goes into the URL and survives a reload", async ({ page }) => {
  const tiles = await mockGibs(page);
  await openApp(page, QUERY);
  await openLayers(page);
  expect(tiles).toEqual([]);
  await select(page).selectOption("nasa-gibs");
  await expect.poll(() => tiles.length).toBeGreaterThan(0);
  await expect.poll(() => active(page)).toEqual({ index: 1, status: "ok" });
  await expect(page).toHaveURL(/l=ghrsst-blended-ospo:v=nasa-gibs/);
  // The chosen source is drawing: nothing to add to the select.
  await expect(page.locator("cw-layers-panel .tree .via")).toHaveCount(0);

  await page.reload();
  await page.waitForFunction(() => Boolean((window as unknown as { __cw?: unknown }).__cw));
  await openLayers(page);
  await expect(select(page)).toHaveValue("nasa-gibs");
  await expect.poll(() => active(page)).toEqual({ index: 1, status: "ok" });

  const sec = await openOnTheMap(page);
  await sec.getByRole("combobox", { name: `Source for ${TITLE}` }).selectOption("");
  await expect.poll(() => active(page)).toEqual({ index: 0, status: expect.any(String) });
  await expect(page).not.toHaveURL(/v=nasa-gibs/);
});

test("fastest source first draws through GIBS, is remembered and keeps axe quiet", async ({ page }) => {
  const tiles = await mockGibs(page);
  await openApp(page, QUERY);
  await openLayers(page);
  await fastest(page).check();
  await expect(page).toHaveURL(/pf=fast/);
  await expect.poll(() => tiles.length).toBeGreaterThan(0);
  await expect.poll(() => active(page)).toEqual({ index: 1, status: "ok" });
  await expect(select(page)).toHaveValue("");
  await expect(page.locator("cw-layers-panel .tree .via")).toContainText("via NASA GIBS");
  await expect(page.locator("cw-layers-panel .tree .via")).toContainText("fastest source first is on");

  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axe.violations.filter((v) => ["serious", "critical"].includes(v.impact ?? ""))).toEqual([]);
  // The control stays inside the drawer, also at the narrowest width.
  await page.setViewportSize({ width: 320, height: 700 });
  const panel = await openLayers(page);
  await expect
    .poll(() =>
      panel.locator(".tree cw-source-select select").evaluate((el) => {
        const host = (el.getRootNode() as ShadowRoot).host;
        const row = host.closest("li")!.getBoundingClientRect();
        return Math.round(el.getBoundingClientRect().right - row.right);
      }),
    )
    .toBeLessThanOrEqual(0);

  // A visit that names no state takes the remembered choice; a link that names state does not.
  await page.goto("/");
  await page.waitForFunction(() => Boolean((window as unknown as { __cw?: unknown }).__cw));
  expect(await state(page)).toHaveProperty("prefer", "fastest");
  await page.goto(`/${QUERY}`);
  await page.waitForFunction(() => Boolean((window as unknown as { __cw?: unknown }).__cw));
  expect(await state(page)).not.toHaveProperty("prefer");
});

test("a chosen source that fails falls back to NOAA and says so", async ({ page }) => {
  await mockGibs(page, 500);
  await openApp(page, `${QUERY}:v=nasa-gibs`);
  await expect.poll(() => active(page)).toEqual({ index: 0, status: "ok" });
  await expect(page.locator("cw-status")).toContainText(
    "NASA GIBS could not draw this date; showing NOAA CoastWatch THREDDS",
  );
  await openLayers(page);
  await expect(select(page)).toHaveValue("nasa-gibs");
  await expect(page.locator("cw-layers-panel .tree .via")).toContainText("via NOAA CoastWatch THREDDS");
});

test("the layer description switches the source and back", async ({ page }) => {
  await mockGibs(page);
  await openApp(page, QUERY);
  const panel = await openLayers(page);
  await panel.getByRole("button", { name: `Layer description: ${TITLE}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: TITLE });
  await dialog.getByRole("button", { name: /^Use NASA GIBS/ }).click();
  await expect.poll(() => active(page)).toEqual({ index: 1, status: "ok" });
  await expect(dialog.getByText("You chose this source.")).toBeVisible();
  await expect(dialog.locator(".services li").first()).toContainText("NASA GIBS");
  await expect(dialog.locator(".services li").first()).toContainText("(in use)");
  await dialog.getByRole("button", { name: "Back to automatic" }).click();
  await expect(dialog.locator(".services li").first()).toContainText("NOAA CoastWatch THREDDS");
  await expect(dialog.getByText("You chose this source.")).toHaveCount(0);
});
