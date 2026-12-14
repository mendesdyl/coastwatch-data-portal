import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openApp, paintedFraction, state, waitForRender } from "./helpers";

test.describe("app shell", () => {
  test("renders basemap tiles onto the map canvas", async ({ page }) => {
    await openApp(page);
    expect(await paintedFraction(page)).toBeGreaterThan(0.9);
  });

  test("switches basemap, including a dated GIBS basemap", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Basemaps" }).click();
    await page.getByRole("radio", { name: /VIIRS NOAA-20/ }).check();
    expect((await state(page)).basemap).toBe("gibs-viirs-n20");
    await waitForRender(page);
    expect(await paintedFraction(page)).toBeGreaterThan(0.5);
  });

  test("opens and closes drawer panels from the rail and keyboard", async ({ page }) => {
    await openApp(page);
    const layers = page.getByRole("button", { name: "Layers", exact: true });
    await layers.click();
    await expect(layers).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("searchbox", { name: "Search layers" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(layers).toHaveAttribute("aria-expanded", "false");
    await expect(layers).toBeFocused();
    await page.keyboard.press("?");
    await expect(page.getByRole("heading", { name: "Help" })).toBeVisible();
  });

  test("steps the date with buttons and [ ] keys", async ({ page }) => {
    await openApp(page);
    // Opens two days back (data lag), like the original portal.
    const opened = (await state(page)).date;
    await page.getByRole("button", { name: "Today" }).click();
    const today = (await state(page)).date;
    expect(opened < today).toBe(true);
    await expect(page.getByRole("button", { name: "Next date" })).toBeDisabled();
    await page.getByRole("button", { name: "Previous date" }).click();
    const prev = (await state(page)).date;
    expect(prev < today).toBe(true);
    await page.locator("#map").click();
    await page.keyboard.press("]");
    expect((await state(page)).date).toBe(today);
    await page.getByLabel("Date (UTC)").fill("2026-01-15");
    await page.getByLabel("Date (UTC)").dispatchEvent("change");
    expect((await state(page)).date).toBe("2026-01-15");
  });

  test("shows cursor coordinates over the map", async ({ page, isMobile }) => {
    test.skip(isMobile, "no hover on phones; readout is hidden");
    await openApp(page);
    const box = (await page.locator("#map").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator("cw-readout")).toContainText(/° [NS], .*° [EW]/);
  });

  test("pans the map and records the view in state", async ({ page, isMobile }) => {
    test.skip(isMobile, "drag gesture differs on touch");
    await openApp(page);
    const before = (await state(page)).view.center;
    const box = (await page.locator("#map").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await state(page)).view.center[0]).toBeLessThan(before[0]);
  });

  test("has no serious accessibility violations", async ({ page }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Layers", exact: true }).click();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
});
