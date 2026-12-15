import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp, state } from "./helpers";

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
  await panel.getByLabel(NAME, { exact: true }).check();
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
    await expect(panel.getByLabel(NAME, { exact: true })).not.toBeChecked();
    await expect(panel.locator(".count")).toHaveCount(0);
  });

  test("removing a layer while the drawer was closed unticks it in the list", async ({ page }) => {
    await openApp(page);
    await clearLayers(page);
    const panel = await addFromList(page);
    await page.keyboard.press("Escape");
    await removeViaLegend(page);
    await page.keyboard.press("l");
    await expect(panel.getByLabel(NAME, { exact: true })).not.toBeChecked();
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
    await expect(panel.getByLabel(NAME, { exact: true })).not.toBeChecked();
    await expect(panel.locator(".count")).toHaveCount(0);
  });

  test("the Active layers panel and rail count are current after a removal made elsewhere", async ({
    page,
  }) => {
    await openApp(page);
    await clearLayers(page);
    await addFromList(page);
    await page.locator('cw-app [data-panel="active"]').click();
    await expect(page.locator("cw-active-panel")).toContainText("Night");
    await page.locator('cw-app [data-panel="layers"]').click();
    await removeViaLegend(page);
    await expect(page.locator('cw-app [data-panel="active"]')).toHaveAttribute(
      "aria-label",
      "Active layers (0)",
    );
    await page.locator('cw-app [data-panel="active"]').click();
    await expect(page.locator("cw-active-panel")).not.toContainText("Night");
  });
});

test.describe("(i) button in the layer list", () => {
  test("opens the product info dialog, Esc closes it and focus returns, checkbox unchanged", async ({
    page,
  }) => {
    await openApp(page);
    await clearLayers(page);
    await page.keyboard.press("l");
    const panel = page.locator("cw-layers-panel");
    await panel.getByRole("searchbox").fill("blended night 2016-present");
    const btn = panel.getByRole("button", { name: `About ${NAME}`, exact: true });
    await expect(btn).toHaveAttribute("title", `About ${NAME}`);
    await btn.click();
    const dialog = page.locator("cw-info-dialog dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { level: 2 })).toContainText("Blended 5km Night");
    expect((await state(page)).layers).toHaveLength(0);
    await expect(panel.getByLabel(NAME, { exact: true })).not.toBeChecked();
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
    await panel.getByLabel(NAME, { exact: true }).focus();
    await page.keyboard.press("Tab");
    const btn = panel.getByRole("button", { name: `About ${NAME}`, exact: true });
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
    const box = (await panel.getByRole("button", { name: `About ${NAME}`, exact: true }).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(40);
    expect(box.height).toBeGreaterThanOrEqual(40);
  });
});

test.describe("date range moved out of the date bar", () => {
  test("the bar has one date input and no range toggle; d2= in a link is ignored", async ({ page }) => {
    await openApp(page, "?d=2026-12-10&d2=2026-12-12&l=ghrsst-blended-ospo");
    await expect(page.locator("cw-datebar").getByRole("button", { name: "Date range" })).toHaveCount(0);
    await expect(page.locator("cw-datebar input[type=date]")).toHaveCount(1);
    expect(page.url()).not.toContain("d2=");
  });

  test("the ERDDAP subset has its own optional To date, empty by default", async ({ page }) => {
    await openApp(page, "?v=-68,38,5&d=2026-12-10&l=ghrsst-blended-ospo");
    await page.getByRole("button", { name: "Active layers" }).click();
    await page.getByRole("button", { name: `Download data: ${NAME}` }).click();
    const menu = page.getByRole("dialog", { name: `Download ${NAME}` });
    const to = menu.getByLabel("To (optional)");
    await expect(to).toHaveValue("");
    const url = menu.getByLabel("Subset (ERDDAP) URL");
    await expect(url).toContainText("(2026-12-10T00:00:00Z)%3a1%3a(2026-12-10T00%3a00%3a00Z)");
    await to.fill("2026-12-12");
    await expect(url).toContainText("(2026-12-10T00:00:00Z)%3a1%3a(2026-12-12T00%3a00%3a00Z)");
    await to.fill("2026-12-01"); // before the start: ignored
    await expect(to).toHaveValue("");
    await expect(to).toHaveAttribute("min", "2026-12-10");
    expect((await state(page)).date).toBe("2026-12-10");
  });
});
