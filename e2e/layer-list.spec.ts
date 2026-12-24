import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { layerToggle, openApp, openOnTheMap, openTo, setLayer, state } from "./helpers";

const NAME = "Blended 5km Night (2016-present)";

async function clearLayers(page: Page) {
  await page.evaluate(() =>
    (window as unknown as { __cw: { store: { update(f: (s: object) => object): void } } }).__cw.store.update(
      (s) => ({ ...s, layers: [], selected: null }),
    ),
  );
}

/** Open Layers with the shortcut, add NAME through the search box, then clear the search. */
async function addFromList(page: Page) {
  await page.keyboard.press("l");
  const panel = page.locator("cw-layers-panel");
  await panel.getByRole("searchbox").fill("blended night 2016-present");
  await setLayer(panel, NAME, true);
  await panel.getByRole("searchbox").fill("");
  await expect(panel.locator(".count").first()).toHaveText("1");
  return panel;
}

async function removeViaLegend(page: Page) {
  await page.keyboard.press("Escape"); // the drawer covers the legend on phones
  const legend = page.locator("cw-legend");
  const header = legend.getByRole("button", { name: /^Legend/ });
  if ((await header.first().getAttribute("aria-expanded")) === "false") await header.first().click();
  await legend.getByRole("button", { name: new RegExp(`^Remove ${NAME.replace(/[()]/g, "\\$&")}`) }).click();
  expect((await state(page)).layers).toHaveLength(0);
}

test.describe("layer list stays in step with the legend", () => {
  test("removing a layer while another panel was showing unticks it in the list", async ({ page }) => {
    await openApp(page);
    await clearLayers(page);
    const panel = await addFromList(page);
    await page.locator('cw-app [data-panel="basemaps"]').click(); // Layers is detached from the DOM now
    await expect(panel).not.toBeAttached();
    await removeViaLegend(page);
    await page.keyboard.press("l");
    await expect(layerToggle(panel, NAME, true)).toHaveAttribute("aria-pressed", "false");
    await expect(panel.locator(".count")).toHaveCount(0);
  });

  test("removing a layer while the drawer was closed unticks it in the list", async ({ page }) => {
    await openApp(page);
    await clearLayers(page);
    const panel = await addFromList(page);
    await page.keyboard.press("Escape");
    await removeViaLegend(page);
    await page.keyboard.press("l");
    await expect(layerToggle(panel, NAME, true)).toHaveAttribute("aria-pressed", "false");
    await expect(panel.locator(".count")).toHaveCount(0);
  });

  test("removing a layer while the list is open updates it at once", async ({ page, isMobile }) => {
    test.skip(isMobile, "the drawer covers the legend on phones");
    await openApp(page);
    await clearLayers(page);
    const panel = await addFromList(page);
    const legend = page.locator("cw-legend");
    const header = legend.getByRole("button", { name: /^Legend/ });
    if ((await header.first().getAttribute("aria-expanded")) === "false") await header.first().click();
    await legend.getByRole("button", { name: /^Remove Blended 5km Night/ }).click();
    await expect(layerToggle(panel, NAME, true)).toHaveAttribute("aria-pressed", "false");
    await expect(panel.locator(".count")).toHaveCount(0);
  });

  test("the Active layers panel and rail count are current after a removal made elsewhere", async ({
    page,
  }) => {
    await openApp(page);
    await clearLayers(page);
    await addFromList(page);
    await page.locator('cw-app [data-panel="active"]').click();
    await expect(page.locator("cw-active-section")).toContainText("Night");
    await page.locator('cw-app [data-panel="layers"]').click();
    await removeViaLegend(page);
    await expect(page.locator('cw-app [data-panel="active"]')).toHaveAttribute(
      "aria-label",
      "Active layers (0)",
    );
    await page.locator('cw-app [data-panel="active"]').click();
    await expect(page.locator("cw-active-section")).not.toContainText("Night");
  });
});

test.describe("(i) button in the layer list", () => {
  test("opens the layer description dialog, Esc closes it and focus returns, toggle unchanged", async ({
    page,
  }) => {
    await openApp(page);
    await clearLayers(page);
    await page.keyboard.press("l");
    const panel = page.locator("cw-layers-panel");
    await panel.getByRole("searchbox").fill("blended night 2016-present");
    const btn = panel.getByRole("button", { name: `Layer description: ${NAME}`, exact: true });
    await expect(btn).toHaveAttribute("title", "Layer description");
    await btn.click();
    const dialog = page.locator("cw-info-dialog dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { level: 2 })).toContainText("Blended 5km Night");
    expect((await state(page)).layers).toHaveLength(0);
    await expect(layerToggle(panel, NAME, true)).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(btn).toBeFocused();
    await expect(page.locator('cw-app [data-panel="layers"]')).toHaveAttribute("aria-expanded", "true");
  });

  test("is reachable by Tab and opens with Enter and Space", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard flow");
    await openApp(page);
    await page.keyboard.press("l");
    const panel = page.locator("cw-layers-panel");
    await panel.getByRole("searchbox").fill("blended night 2016-present");
    await layerToggle(panel, NAME).focus();
    await page.keyboard.press("Tab");
    const btn = panel.getByRole("button", { name: `Layer description: ${NAME}`, exact: true });
    await expect(btn).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("cw-info-dialog dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(btn).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.locator("cw-info-dialog dialog")).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });

  test("has a touch target of at least 40px on phones", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone only");
    await openApp(page);
    await page.locator('cw-app [data-panel="layers"]').click();
    const panel = page.locator("cw-layers-panel");
    await panel.getByRole("searchbox").fill("blended night 2016-present");
    const box = (await panel
      .getByRole("button", { name: `Layer description: ${NAME}`, exact: true })
      .boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(40);
    expect(box.height).toBeGreaterThanOrEqual(40);
  });
});

test.describe("shared To date", () => {
  test("d2= in a link fills the date bar's To date and stays in the URL", async ({ page }) => {
    await openApp(page, "?d=2026-12-10&d2=2026-12-12&l=ghrsst-blended-ospo");
    await expect(page.getByLabel("To", { exact: true })).toBeVisible();
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("2026-12-12");
    await expect.poll(() => page.url()).toContain("d2=2026-12-12");
  });

  test("the ERDDAP subset uses the date bar's To date (no separate field in the menu)", async ({ page }) => {
    await openApp(page, "?v=-68,38,5&d=2026-12-10&l=ghrsst-blended-ospo");
    const to = await openTo(page);
    await to.fill("2026-12-12");
    await to.dispatchEvent("change");
    const section = await openOnTheMap(page);
    await section.getByRole("button", { name: `Download data: ${NAME}` }).click();
    const menu = page.getByRole("dialog", { name: `Download ${NAME}` });
    await expect(menu.getByLabel("To (optional)")).toHaveCount(0);
    await expect(menu.getByLabel("Subset (ERDDAP) URL")).toContainText(
      "(2026-12-10T00:00:00Z)%3a1%3a(2026-12-12T00%3a00%3a00Z)",
    );
  });
});

const ENDED = "Ocean Heat Content (Atlantic Daily stops 18-Jan-2024)";

/** Serves the real latest.json with some layers' entries replaced (null removes one), so these tests don't depend on what the last snapshot run found. */
async function patchLatest(page: Page, entries: Record<string, { start?: string; latest: string } | null>) {
  await page.route("**/snapshots/latest.json", async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { layers: Record<string, unknown> };
    const layers = Object.fromEntries(
      Object.entries({ ...body.layers, ...entries }).filter(([, entry]) => entry !== null),
    );
    await route.fulfill({ response: res, json: { ...body, layers } });
  });
}

async function searchEnded(page: Page) {
  await page.keyboard.press("l");
  const panel = page.locator("cw-layers-panel");
  await panel.getByRole("searchbox").fill("Ocean Heat Content Atlantic Daily");
  const row = panel.locator("li.row").filter({ has: layerToggle(page, ENDED) });
  await expect(row).toHaveCount(1);
  return { panel, row };
}

test.describe("ended layers in the layer list", () => {
  test("show their date range under the name, muted, with no red badge", async ({ page }) => {
    await patchLatest(page, { ohcna: { start: "2020-04-30", latest: "2024-01-18" } });
    await openApp(page);
    const { panel, row } = await searchEnded(page);
    const range = row.locator(".range");
    await expect(range.locator("[aria-hidden=true]")).toHaveText("2020-04-30 – 2024-01-18");
    await expect(range.locator(".visually-hidden")).toHaveText("Ended. Data from 2020-04-30 to 2024-01-18");
    await expect(panel.locator(".badge.ended")).toHaveCount(0);
    await expect(row.locator(".badge")).toHaveCount(0);
    const name = (await row.locator(".name").boundingBox())!;
    const tag = (await range.boundingBox())!;
    expect(tag.y).toBeGreaterThanOrEqual(name.y + name.height - 1);
    // Muted text colour, not the error red.
    const [rangeColour, errorColour] = await row.evaluate((el) => {
      const probe = document.createElement("span");
      probe.style.color = "var(--cw-error)";
      document.body.append(probe);
      const err = getComputedStyle(probe).color;
      probe.remove();
      return [getComputedStyle(el.querySelector(".range")!).color, err];
    });
    expect(rangeColour).not.toBe(errorColour);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });

  test('without a first date it reads "until …"', async ({ page }) => {
    await patchLatest(page, { ohcna: { latest: "2024-01-18" } });
    await openApp(page);
    const { row } = await searchEnded(page);
    await expect(row.locator(".range [aria-hidden=true]")).toHaveText("until 2024-01-18");
    await expect(row.locator(".range .visually-hidden")).toHaveText("Ended. Data until 2024-01-18");
  });

  test("the range comes from the status note or title when no snapshot knows the layer", async ({ page }) => {
    await patchLatest(page, { gfsozone: null });
    await openApp(page);
    await page.keyboard.press("l");
    const panel = page.locator("cw-layers-panel");
    await panel.getByRole("searchbox").fill("GFS Forecast Total Ozone");
    await expect(panel.locator(".range [aria-hidden=true]")).toHaveText("until 2023-11-29");
  });
});

test.describe("layer list scroll area", () => {
  test("the (i) button is pinned to the card's right edge and clear of the scrollbar", async ({ page }) => {
    await openApp(page);
    await page.keyboard.press("l");
    const panel = page.locator("cw-layers-panel");
    await panel.getByRole("searchbox").fill("sst");
    const rows = panel.locator("li.row").filter({ has: page.locator(".info") });
    await expect(rows.first()).toBeVisible();
    const scroller = page.locator("cw-app .drawer-body");
    const overflows = await scroller.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(overflows).toBe(true); // the case where a scrollbar could cover the button
    const clientRight = await scroller.evaluate((el) => el.getBoundingClientRect().left + el.clientWidth);
    for (const i of [0, 1, 2]) {
      const row = (await rows.nth(i).boundingBox())!;
      const btn = (await rows.nth(i).locator(".info").boundingBox())!;
      expect(row.x + row.width - (btn.x + btn.width)).toBeLessThanOrEqual(12);
      expect(btn.x + btn.width).toBeLessThanOrEqual(clientRight);
    }
    const thin = await scroller.evaluate((el) => getComputedStyle(el).scrollbarWidth);
    expect(thin).toBe("thin");
  });
});

test.describe("drawer width cap", () => {
  for (const vp of [
    { width: 1280, height: 800 },
    { width: 900, height: 700 },
    { width: 680, height: 700 },
  ]) {
    test(`the drawer stays within two thirds of a ${vp.width}x${vp.height} window`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, "phones use the full-width sheet");
      await page.setViewportSize(vp);
      await openApp(page);
      await page.keyboard.press("l");
      const box = (await page.locator("cw-app .drawer-pos").boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual((vp.width * 2) / 3 + 1);
      for (const id of ["active", "toolkit", "userdata", "l2", "cart", "basemaps"]) {
        const btn = page.locator(`cw-app [data-panel="${id}"]`);
        if (!(await btn.count())) continue;
        await btn.click();
        const b = (await page.locator("cw-app .drawer-pos").boundingBox())!;
        expect(b.x + b.width).toBeLessThanOrEqual((vp.width * 2) / 3 + 1);
        const overflow = await page
          .locator("cw-app .drawer-body")
          .evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(overflow).toBeLessThanOrEqual(1);
      }
    });
  }

  test("the download menu opened from a panel stays within two thirds too", async ({ page, isMobile }) => {
    test.skip(isMobile, "the menu is a bottom sheet on phones");
    await page.setViewportSize({ width: 900, height: 700 });
    await openApp(page, "?v=-68,38,5&d=2026-12-10&l=ghrsst-blended-ospo");
    const section = await openOnTheMap(page);
    await section.getByRole("button", { name: `Download data: ${NAME}` }).click();
    const menu = page.getByRole("dialog", { name: `Download ${NAME}` });
    await expect(menu).toBeVisible();
    const b = (await menu.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual((900 * 2) / 3 + 1);
  });
});
