import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const NAME = "Blended 5km Night (2016-present)"; // palette Rainbow, 271 to 310 Kelvin, linear

async function clearLayers(page: Page) {
  await page.evaluate(() =>
    (window as unknown as { __cw: { store: { update(f: (s: object) => object): void } } }).__cw.store.update(
      (s) => ({ ...s, layers: [], selected: null }),
    ),
  );
}

async function setStyle(page: Page, patch: Record<string, unknown>) {
  await page.evaluate((p) => {
    type L = { id: string };
    (
      window as unknown as { __cw: { store: { update(f: (s: { layers: L[] }) => object): void } } }
    ).__cw.store.update((s) => ({ ...s, layers: s.layers.map((l) => ({ ...l, ...p })) }));
  }, patch);
}

async function openList(page: Page) {
  await page.keyboard.press("l");
  const panel = page.locator("cw-layers-panel");
  await panel.getByRole("searchbox").fill("blended night 2016-present");
  return panel;
}

test.describe("layer list colour bar", () => {
  test("a checked gridded layer shows a horizontal palette bar with min and max, and unchecking removes it", async ({
    page,
  }) => {
    await openApp(page);
    await clearLayers(page);
    const panel = await openList(page);
    const bars = panel.locator("ul.results cw-palette-bar");
    await expect(bars).toHaveCount(0);
    await panel.getByLabel(NAME, { exact: true }).check();
    const img = bars.getByRole("img");
    await expect(img).toHaveAttribute("aria-label", "Palette: 271 to 310 K");
    const box = await img.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan((box?.height ?? 0) * 5);
    await expect(bars.locator(".min")).toHaveText("271");
    await expect(bars.locator(".max")).toHaveText("310");
    await expect(bars.locator(".units")).toHaveText("K");
    // interior ticks sit on round numbers
    await expect(bars.locator(".tick")).toHaveText(["280", "290", "300"]);
    await panel.getByLabel(NAME, { exact: true }).uncheck();
    await expect(bars).toHaveCount(0);
  });

  test("changing the style range or scale updates the labels", async ({ page }) => {
    await openApp(page);
    await clearLayers(page);
    const panel = await openList(page);
    await panel.getByLabel(NAME, { exact: true }).check();
    const bars = panel.locator("ul.results cw-palette-bar");
    await setStyle(page, { range: [0, 32] });
    await expect(bars.locator(".min")).toHaveText("0");
    await expect(bars.locator(".max")).toHaveText("32");
    await expect(bars.getByRole("img")).toHaveAttribute("aria-label", "Palette: 0 to 32 K");
    await setStyle(page, { range: [1, 100], scale: "log" });
    await expect(bars.locator(".tick")).toHaveText(["10"]);
    await expect(bars.getByRole("img")).toHaveAttribute("aria-label", /logarithmic/);
    await setStyle(page, { palette: "greyscale" });
    await expect(bars.getByRole("img")).toHaveCSS("background-image", /rgb\(0, 0, 0\)/);
  });

  test("fits the panel and passes an axe scan", async ({ page }) => {
    await openApp(page);
    await clearLayers(page);
    const panel = await openList(page);
    await panel.getByLabel(NAME, { exact: true }).check();
    const img = panel.locator("ul.results cw-palette-bar").getByRole("img");
    const [b, p] = await Promise.all([img.boundingBox(), panel.boundingBox()]);
    expect(b && p && b.x + b.width <= p.x + p.width + 1).toBe(true);
    expect(b?.width ?? 0).toBeGreaterThan(150);
    const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(res.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });

  test("a layer without a colour scale stays compact", async ({ page }) => {
    await openApp(page);
    await clearLayers(page);
    await page.keyboard.press("l");
    const panel = page.locator("cw-layers-panel");
    await panel.getByRole("searchbox").fill("true color");
    const box = panel.getByRole("checkbox").first();
    await box.check();
    await expect(box).toBeChecked();
    await expect(panel.locator("cw-palette-bar:not([hidden])")).toHaveCount(0);
  });

  test.describe("active layer in the list", () => {
    test.skip(({ viewport }) => (viewport?.width ?? 0) <= 640, "desktop drawer layout");

    test("opens on the active layer, shows its palette, and keeps the (i) button pinned right", async ({
      page,
    }) => {
      await openApp(page, "?l=ghrsst-blended-ospo");
      const panel = page.locator("cw-layers-panel");
      if (!(await panel.isVisible())) await page.keyboard.press("l");
      await expect(panel).toBeVisible();
      const row = panel.locator("li.row", { has: page.getByLabel(NAME, { exact: true }) });
      await expect(row.getByLabel(NAME, { exact: true })).toBeChecked();
      await expect(row.locator("cw-palette-bar")).toBeVisible();
      // let the scroll-into-view (after the bar rendered) settle
      await expect
        .poll(async () => {
          const [r, p, bar] = await Promise.all([
            row.boundingBox(),
            panel.boundingBox(),
            row.locator("cw-palette-bar").boundingBox(),
          ]);
          if (!r || !p || !bar) return false;
          return r.y >= p.y && bar.y + bar.height <= p.y + p.height + 1;
        })
        .toBe(true);

      const sibling = panel
        .locator("details[open] > ul > li.row", { hasNot: page.locator("cw-palette-bar") })
        .filter({ has: page.locator("button.info") })
        .first();
      const [ar, ai, ir, ii] = await Promise.all([
        row.boundingBox(),
        row.locator("button.info").boundingBox(),
        sibling.boundingBox(),
        sibling.locator("button.info").boundingBox(),
      ]);
      expect(ar && ai && ir && ii).toBeTruthy();
      expect(Math.abs(ai!.x + ai!.width - (ii!.x + ii!.width))).toBeLessThanOrEqual(1);
      expect(ar!.x + ar!.width - (ai!.x + ai!.width)).toBeLessThanOrEqual(8);
      // the colour bar sits on its own line under the first line
      const bar = await row.locator("cw-palette-bar").boundingBox();
      expect(bar!.y).toBeGreaterThanOrEqual(ai!.y + ai!.height - 1);
    });
  });
});
