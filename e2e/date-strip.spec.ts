import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openApp, state } from "./helpers";

// Fixed clock: today is 2026-12-14 (UTC), 12:34.
const NOW = "2026-12-14T12:34:00Z";
const days = (page: import("@playwright/test").Page) => page.locator("cw-datebar ol.strip button.day");
const label = (page: import("@playwright/test").Page, i: number) =>
  days(page).nth(i).locator(".visually-hidden");

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(NOW) });
  await page.route("**/snapshots/latest.json", (r) =>
    r.fulfill({
      json: { generated: NOW, layers: { "tc-goes19": { latest: "2026-12-14", latestTime: "12:10" } } },
    }),
  );
});

test.describe("rolling day strip", () => {
  test("has 5 buttons and ends at today when today is selected", async ({ page }) => {
    await openApp(page, "?l=sla&d=2026-12-14");
    await expect(days(page)).toHaveCount(5);
    await expect(label(page, 0)).toHaveText("Thursday, December 10, 2026");
    await expect(label(page, 4)).toHaveText("Monday, December 14, 2026");
    await expect(days(page).last()).toHaveAttribute("aria-current", "date");
  });

  test("centres a past selection and re-centres when a day is clicked", async ({ page }) => {
    await openApp(page, "?l=sla&d=2026-12-10");
    await expect(label(page, 0)).toHaveText("Tuesday, December 8, 2026");
    await expect(label(page, 4)).toHaveText("Saturday, December 12, 2026");
    await expect(days(page).nth(2)).toHaveAttribute("aria-current", "date");
    await days(page).first().click();
    expect((await state(page)).date).toBe("2026-12-08");
    await expect(label(page, 0)).toHaveText("Sunday, December 6, 2026");
    await expect(label(page, 4)).toHaveText("Thursday, December 10, 2026");
    await expect(days(page).nth(2)).toHaveAttribute("aria-current", "date");
    // Previous / next re-centre too.
    await page.getByRole("button", { name: "Next date" }).click();
    await expect(label(page, 2)).toHaveText("Wednesday, December 9, 2026");
  });

  test("is capped at today near the end", async ({ page }) => {
    await openApp(page, "?l=sla&d=2026-12-13");
    await expect(label(page, 0)).toHaveText("Thursday, December 10, 2026");
    await expect(label(page, 4)).toHaveText("Monday, December 14, 2026");
    await expect(days(page).nth(3)).toHaveAttribute("aria-current", "date");
  });

  test("shows on every viewport with touch-sized buttons", async ({ page }) => {
    await openApp(page, "?l=sla&d=2026-12-10");
    await expect(days(page)).toHaveCount(5);
    for (let i = 0; i < 5; i++) {
      await expect(days(page).nth(i)).toBeVisible();
      const b = (await days(page).nth(i).boundingBox())!;
      if (page.viewportSize()!.width <= 640) {
        expect(b.width, `day ${i} width`).toBeGreaterThanOrEqual(40);
        expect(b.height, `day ${i} height`).toBeGreaterThanOrEqual(40);
      }
      expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    }
  });

  test("on a phone the date bar leaves most of the map visible", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone project only");
    await openApp(page, "?l=sla&d=2026-12-10");
    const bar = (await page.locator("cw-datebar .bar").boundingBox())!;
    expect(bar.height).toBeLessThanOrEqual(150);
    expect(bar.x).toBeGreaterThanOrEqual(0);
    expect(bar.x + bar.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  });
});

test.describe("hour and minute selects", () => {
  test("are shown disabled, with a UTC suffix and a tooltip, for a daily layer", async ({ page }) => {
    await openApp(page, "?l=sla&d=2026-12-10");
    const hour = page.getByLabel("Hour (UTC)");
    const minute = page.getByLabel("Minute (UTC)");
    await expect(hour).toBeVisible();
    await expect(hour).toBeDisabled();
    await expect(minute).toBeDisabled();
    await expect(hour).toHaveAttribute("title", /Only hourly and 10-minute layers use the time/);
    await expect(page.locator("cw-datebar .utc")).toHaveText("UTC");
    await expect(page.locator("cw-datebar label[for=hour]")).toHaveText("Hour");
    await expect(page.locator("cw-datebar label[for=minute]")).toHaveText("Min");
  });

  test("are enabled with a GOES layer", async ({ page }) => {
    await openApp(page, "?l=tc-goes19&d=2026-12-10T12:00Z");
    await expect(page.getByLabel("Hour (UTC)")).toBeEnabled();
    await expect(page.getByLabel("Minute (UTC)")).toBeEnabled();
  });

  test("pass axe in both states", async ({ page }) => {
    for (const q of ["?l=sla&d=2026-12-10", "?l=tc-goes19&d=2026-12-10T12:00Z"]) {
      await openApp(page, q);
      const r = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
    }
  });
});
