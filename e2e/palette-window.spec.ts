import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { onTheMap, openApp, openOnTheMap } from "./helpers";

const TITLE = "Blended 5km Night (2016-present)"; // palette Rainbow, 271 to 310 Kelvin, linear
const URL_Q = "?v=-68,23,3&d=2026-12-10&l=ghrsst-blended-ospo";

const layerField = async (page: Page, key: string) =>
  page.evaluate((k) => {
    const raw = new URL(location.href).searchParams.getAll("l").join(";");
    return new RegExp(`:${k}=([^:;]*)`).exec(raw)?.[1] ?? null;
  }, key);

async function openWindow(page: Page, query = URL_Q, title = TITLE) {
  await openApp(page, query);
  const section = await openOnTheMap(page);
  // The card's tool row button (the colour bar above it opens the same window).
  const btn = section
    .locator('button[data-tool="palette"]')
    .and(section.getByRole("button", { name: `Edit palette: ${title}` }));
  await btn.click();
  const win = page.locator("cw-palette-window");
  await expect(win).toBeVisible();
  return { btn, win };
}

test.describe("palette window", () => {
  test("opens from the card, edits the range and palette through the URL, resets, and closes with Esc", async ({
    page,
  }) => {
    const { btn, win } = await openWindow(page);
    await expect(win.getByRole("dialog", { name: `Palette: ${TITLE}` })).toBeVisible();
    // the old inline controls are gone
    await expect(onTheMap(page).getByText("Data range")).toHaveCount(0);

    const max = win.getByRole("slider", { name: "Maximum" });
    const min = win.getByRole("slider", { name: "Minimum" });
    await expect(min).toBeFocused();
    await expect(max).toHaveAttribute("aria-valuenow", "310");
    await expect(max).toHaveAttribute("aria-valuetext", "310 K");
    await expect(min).toHaveAttribute("aria-valuetext", "271 K");

    await max.focus();
    await page.keyboard.press("Shift+ArrowLeft");
    await expect(max).toHaveAttribute("aria-valuenow", /^30[0-9.]+$/);
    await expect(win.locator('[data-field="max"]')).not.toHaveValue("310");
    await expect.poll(() => layerField(page, "r"), { timeout: 3000 }).toMatch(/^271,30\d/);

    await page.keyboard.press("Home"); // cannot cross the minimum
    const lo = Number(await min.getAttribute("aria-valuenow"));
    expect(Number(await max.getAttribute("aria-valuenow"))).toBeGreaterThan(lo);

    await win.getByRole("button", { name: "Greyscale" }).click();
    await expect.poll(() => layerField(page, "p")).toBe("greyscale");
    await win.locator('[data-field="max"]').fill("305");
    await win.locator('[data-field="max"]').press("Enter");
    await expect(max).toHaveAttribute("aria-valuenow", "305");
    await win.locator('[data-field="min"]').fill("280");
    await win.locator('[data-field="min"]').press("Enter");
    await expect(min).toHaveAttribute("aria-valuenow", "280");

    await win.getByRole("button", { name: "Reset" }).click();
    await expect.poll(() => layerField(page, "p")).toBeNull();
    await expect.poll(() => layerField(page, "r")).toBeNull();
    await expect(max).toHaveAttribute("aria-valuenow", "310");

    await page.keyboard.press("Escape");
    await expect(win).toHaveCount(0);
    await expect(btn).toBeFocused();
  });

  test("dragging a handle moves it and updates the URL", async ({ page, isMobile }) => {
    test.skip(isMobile, "pointer drag is covered on desktop");
    const { win } = await openWindow(page);
    const max = win.getByRole("slider", { name: "Maximum" });
    const box = (await max.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 60, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    expect(Number(await max.getAttribute("aria-valuenow"))).toBeLessThan(310);
    await expect.poll(() => layerField(page, "r")).not.toBeNull();
  });

  test("passes an axe scan", async ({ page }) => {
    const { win } = await openWindow(page);
    await expect(win).toBeVisible();
    const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    const bad = res.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  });

  test("outside-the-range controls set the URL and the tile request, and Reset clears them", async ({
    page,
  }) => {
    const { win } = await openWindow(page);
    const urls: string[] = [];
    page.on("request", (r) => urls.push(r.url()));
    await win
      .getByRole("group", { name: "Above maximum" })
      .getByRole("radio", { name: "Transparent" })
      .check();
    await expect.poll(() => layerField(page, "x")).toBe("dt");
    await expect.poll(() => urls.some((u) => u.includes("ABOVEMAXCOLOR=transparent"))).toBe(true);
    await win.getByRole("button", { name: "Reset" }).click();
    await expect.poll(() => layerField(page, "x")).toBeNull();
    await expect(
      win.getByRole("group", { name: "Above maximum" }).getByRole("radio", { name: /Black/ }),
    ).toBeChecked();
  });

  test("hosts without outside-range support get no such controls", async ({ page }) => {
    const { win } = await openWindow(
      page,
      "?v=-68,23,3&d=2026-12-10&l=gfstemp",
      "GFS Forecast Surface Temperature",
    );
    await expect(win.getByRole("slider", { name: "Maximum" })).toBeVisible();
    await expect(win.getByRole("group", { name: "Above maximum" })).toHaveCount(0);
  });
});
