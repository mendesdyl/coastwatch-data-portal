// Which services have a layer's data, and when: the date tag and its panel, the red (i) of a layer that no
// service has, its explanation, and the version tag. Facts come from a mocked coverage.json.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mockCoverage, mockThredds, openApp, state } from "./helpers";

const SOUND = "cdom300-olcilis"; // has a backup that stopped on 2025-02-28
const RADAR = "nrcs-sar"; // has no backup
const LIGHT = "nlw410-viirs-d"; // has no backup either
const GONE = { state: "removed", detail: "HTTP 404", since: "2026-12-14" };

async function patchLatest(page: Page, entries: Record<string, unknown>) {
  await page.route("**/snapshots/latest.json", async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { layers: Record<string, unknown> };
    await route.fulfill({ response: res, json: { ...body, layers: { ...body.layers, ...entries } } });
  });
}

/** The row of a layer in the search results of the Layers panel. */
async function findRow(page: Page, id: string) {
  const title = await page.evaluate((layerId) => {
    const cw = (window as unknown as { __cw: import("../src/ui/context").AppContext }).__cw;
    return cw.config.layers.get(layerId)!.title;
  }, id);
  const panel = page.locator("cw-layers-panel");
  if (!(await panel.isVisible())) await page.keyboard.press("l");
  await panel.getByRole("searchbox").fill(title);
  const row = panel.locator("li.row").filter({ has: page.locator(`button.pick[data-layer="${id}"]`) });
  await expect(row).toHaveCount(1);
  return {
    title,
    row,
    tag: row.locator("cw-date-tag button.date-tag"),
    tip: row.locator("cw-date-tag .tip"),
  };
}
const setDate = (page: Page, date: string) =>
  page.evaluate((d) => {
    const cw = (window as unknown as { __cw: import("../src/ui/context").AppContext }).__cw;
    cw.store.update((s) => ({ ...s, date: d }));
  }, date);
const dialog = (page: Page) => page.locator("cw-info-dialog dialog");
const serious = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-14T12:00:00Z") });
});

test.describe("date tag", () => {
  test("appears for a day without data and goes away on a day with data", async ({ page }) => {
    await patchLatest(page, { [LIGHT]: { start: "2017-01-01", latest: "2026-12-10" } });
    await openApp(page, "?d=2026-12-12");
    const { row, tag } = await findRow(page, LIGHT);
    await expect(tag).toHaveText("2017-01-01 to 2026-12-10");
    await expect(row.locator("button.pick")).toBeEnabled();
    await setDate(page, "2026-12-10");
    await expect(tag).toHaveCount(0);
    await setDate(page, "2016-12-31");
    await expect(tag).toHaveText("2017-01-01 to 2026-12-10");
  });

  test("shows the backup's dates when NOAA's files are gone, and explains it on hover", async ({ page }) => {
    await patchLatest(page, { [SOUND]: { start: "2024-01-15", latest: "2026-12-13" } });
    await mockCoverage(page, { down: { [SOUND]: GONE } });
    await openApp(page, "?d=2026-12-10");
    const { title, tag, tip } = await findRow(page, SOUND);
    await expect(tag).toHaveText("2017-01-01 to 2025-02-28");
    await tag.hover();
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("NOAA CoastWatch THREDDS is unavailable for this layer at the moment.");
    await expect(tip).toContainText(
      "Only the backup NOAA PolarWatch ERDDAP has data. No data for 10 Dec 2026.",
    );
    await expect(tip).toContainText("NOAA PolarWatch ERDDAP: 2017-01-01 to 2025-02-28");
    const box = (await tip.boundingBox())!;
    const view = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(view.width);
    expect(box.y + box.height).toBeLessThanOrEqual(view.height);

    // The pointer can move into the panel without closing it.
    const mail = tip.getByRole("link", { name: "Email NOAA CoastWatch" });
    await mail.hover();
    await page.clock.runFor(1000);
    await expect(tip).toBeVisible();
    const href = decodeURIComponent((await mail.getAttribute("href"))!);
    expect(href).toMatch(/^mailto:coastwatch\.info@noaa\.gov\?subject=/);
    expect(href).toContain(`Layer: ${title} (${SOUND})`);
    expect(href).toContain("Date selected: 10 Dec 2026");
    expect(href).toMatch(
      /File URL: https:\/\/coastwatch\.noaa\.gov\/thredds\/wms\/ChlCDOMOLCIs3abRegionDailyLIS\/.*\.nc/,
    );
    expect(href).toContain("Page: http://localhost");
    expect(await serious(page)).toEqual([]);

    await page.mouse.move(view.width - 5, 5);
    await page.clock.runFor(1000);
    await expect(tip).toHaveCount(0);
  });

  test("works from the keyboard: Tab reaches the links, Esc closes only the panel", async ({ page }) => {
    await patchLatest(page, { [LIGHT]: { start: "2017-01-01", latest: "2026-12-10" } });
    await openApp(page, "?d=2026-12-12");
    const { row, tag, tip } = await findRow(page, LIGHT);
    await row.locator("button.info").focus();
    await page.keyboard.press("Tab");
    await expect(tag).toBeFocused();
    await expect(tip).toBeVisible();
    await expect(tag).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(tip.getByRole("button", { name: "More about these services and dates" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(tip.getByRole("link", { name: /Email/ })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(tip).toHaveCount(0);
    await expect(tag).toBeFocused();
    await expect(page.locator("cw-layers-panel")).toBeVisible();
  });

  test("leads to the services and dates in the layer description", async ({ page }) => {
    await patchLatest(page, { [SOUND]: { start: "2024-01-15", latest: "2026-12-13" } });
    await openApp(page, "?d=2020-01-01");
    const { tag, tip } = await findRow(page, SOUND);
    await expect(tag).toHaveCount(0); // the backup has this day
    await setDate(page, "2026-12-14");
    await tag.click();
    await tip.getByRole("button", { name: "More about these services and dates" }).click();
    await expect(tip).toHaveCount(0);
    const dates = dialog(page).locator("[data-role=dates]");
    await expect(dates).toBeFocused();
    await expect(dates.locator("li")).toContainText([
      /NOAA CoastWatch THREDDS\s+2024-01-15 to 2026-12-13\. No data for 14 Dec 2026/,
      /NOAA PolarWatch ERDDAP: Sentinel-3 OLCI Long Island Sound 300 m, provisional: aCDOM\(300\)\s+2017-01-01 to 2025-02-28/,
    ]);
    await expect(dates.getByRole("link", { name: "Email NOAA CoastWatch" })).toBeVisible();
  });
});

test.describe("a layer that no service has", () => {
  test.beforeEach(async ({ page }) => {
    await mockCoverage(page, { down: { [RADAR]: GONE } });
    await mockThredds(page); // first, so that the failing route below wins
    await page.route("**/coastwatch.noaa.gov/thredds/wms/SARnrcs**/**", (r) =>
      r.fulfill({ status: 404, body: "" }),
    );
  });

  test("has a red (i) and a tag that say so, and stays selectable", async ({ page }) => {
    await openApp(page, "?d=2026-12-10");
    const { title, row, tag } = await findRow(page, RADAR);
    const info = row.locator("button.info");
    await expect(info).toHaveAccessibleName(`Layer description: ${title} (no data available)`);
    const [red, plain] = await info.evaluate((el) => {
      const probe = document.createElement("span");
      probe.style.color = "var(--cw-error)";
      document.body.append(probe);
      const wanted = getComputedStyle(probe).color;
      probe.remove();
      return [getComputedStyle(el).color === wanted, el.classList.contains("no-data")];
    });
    expect([red, plain]).toEqual([true, true]);
    await expect(tag).toHaveText("No data available");
    expect(await serious(page)).toEqual([]);

    const other = await findRow(page, LIGHT);
    await expect(other.row.locator("button.info")).toHaveAccessibleName(`Layer description: ${other.title}`);
    await expect(other.row.locator("button.info")).not.toHaveClass(/no-data/);
  });

  test("opens its description at the explanation when it is added", async ({ page }) => {
    await openApp(page, "?d=2026-12-10&l=");
    const { title, row } = await findRow(page, RADAR);
    await row.locator("button.pick").click();
    const why = dialog(page).locator("[data-role=no-data]");
    await expect(why).toBeFocused();
    await expect(why).toContainText("No data available");
    await expect(why).toContainText(
      'it answers "not found" (HTTP 404). The site first saw this on 14 Dec 2026.',
    );
    await expect(why).toContainText("That is why its information icon is red");
    await expect(why).toContainText("Notes: NOAA removed this product from THREDDS");
    await expect(why.getByRole("link", { name: "Email NOAA CoastWatch" })).toBeVisible();
    expect(await serious(page)).toEqual([]);
    expect((await state(page)).layers.map((l) => l.id)).toContain(RADAR);

    await dialog(page).getByRole("button", { name: "Close layer description" }).click();
    const notice = page.locator("cw-nodata-notice .notice");
    await expect(notice).toContainText(`${title} has no data at the moment: no service can show it.`);
    await expect(notice.getByRole("button", { name: /^Jump to/ })).toHaveCount(0);
    await notice.getByRole("button", { name: `See why ${title} has no data` }).click();
    await expect(why).toBeFocused();
  });

  test("a shared link does not open the description by itself", async ({ page }) => {
    await openApp(page, `?d=2026-12-10&l=${RADAR}`);
    await expect(page.locator("cw-nodata-notice .notice")).toContainText("no service can show it");
    await expect(page.locator("cw-info-dialog")).toHaveCount(0);
  });

  test("turns normal again as soon as the server draws it", async ({ page }) => {
    await page.unroute("**/coastwatch.noaa.gov/thredds/wms/SARnrcs**/**");
    await openApp(page, `?d=2026-12-10&l=${RADAR}`);
    const { row } = await findRow(page, RADAR);
    await expect(row.locator("button.info")).not.toHaveClass(/no-data/);
    await expect(page.locator("cw-nodata-notice .notice")).toHaveCount(0);
  });
});

test("the version tag names the product's version and data type", async ({ page }) => {
  await openApp(page, "?d=2026-12-10");
  const { title, row } = await findRow(page, "acsponppviirsl3-u");
  expect(title).not.toMatch(/v2\.8/);
  await expect(row.locator(".version [aria-hidden=true]")).toHaveText("v2.8 NRT");
  await expect(row.locator(".version")).toHaveAttribute("title", "Version 2.8, near real-time data");
  await page.locator("cw-layers-panel").getByRole("searchbox").fill("v3.1");
  await expect(
    page.locator("cw-layers-panel li.row .name").filter({ hasText: "Coral Reef Watch" }),
  ).toHaveCount(4);
});
