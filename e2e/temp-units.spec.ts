import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { expandLegend, openApp, openOnTheMap } from "./helpers";

const SST = { id: "ghrsst-blended-ospo", title: "Blended 5km Night (2016-present)" }; // 271 to 310 Kelvin
const ANOMALY = { id: "crwsstanomaly", title: "Coral Reef Watch SST Anomaly (1985-present)" }; // -5 to 5 °C
const WIND = { id: "nceiblendnrtwind" };
const query = (id: string) => `?v=-68,23,3&d=2026-12-10&l=${id}`;

const rangeInUrl = (page: Page) =>
  page.evaluate(() => {
    const raw = new URL(location.href).searchParams.getAll("l").join(";");
    return /:r=([^:;]*)/.exec(raw)?.[1] ?? null;
  });

async function openWindow(page: Page, title: string) {
  const section = await openOnTheMap(page);
  await section
    .locator('button[data-tool="palette"]')
    .and(section.getByRole("button", { name: `Edit palette: ${title}` }))
    .click();
  const win = page.locator("cw-palette-window");
  await expect(win).toBeVisible();
  return win;
}

/** The legend with its first layer's colour scale open. */
async function openLegend(page: Page) {
  await page.keyboard.press("Escape"); // the drawer covers the legend on phones
  const legend = page.locator("cw-legend");
  await expandLegend(page);
  const name = legend.locator("button.name").first();
  if ((await name.getAttribute("aria-expanded")) !== "true") await name.click();
  return legend;
}

test.describe("temperature units", () => {
  test("the palette editor shows and takes °C and °F; the URL stays in kelvin", async ({ page }) => {
    await openApp(page, query(SST.id));
    const win = await openWindow(page, SST.title);
    const min = win.getByRole("slider", { name: "Minimum" });
    const max = win.getByRole("slider", { name: "Maximum" });
    const minField = win.locator('[data-field="min"]');
    const maxField = win.locator('[data-field="max"]');
    const unit = win.getByRole("group", { name: "Temperature unit" });
    await expect(unit.getByRole("button", { name: /kelvin/ })).toHaveAttribute("aria-pressed", "true");
    await expect(max).toHaveAttribute("aria-valuetext", "310 K");

    await unit.getByRole("button", { name: /Fahrenheit/ }).click();
    await expect(max).toHaveAttribute("aria-valuetext", "98.33 °F");
    await expect(maxField).toHaveValue("98.33");
    expect(await rangeInUrl(page)).toBeNull();

    await unit.getByRole("button", { name: /Celsius/ }).click();
    await expect(min).toHaveAttribute("aria-valuetext", "-2.15 °C");
    await expect(min).toHaveAttribute("aria-valuenow", "-2.15");
    await expect(minField).toHaveValue("-2.15");
    await expect(maxField).toHaveValue("36.85");
    await expect(win.locator(".axis")).toContainText("20");
    await expect(win.locator(".units")).toContainText("°C");
    // the card's colour bar follows
    const bar = page.locator("cw-active-section cw-palette-bar");
    await expect(bar.getByRole("img")).toHaveAttribute("aria-label", /-2\.15 to 36\.85 degrees Celsius/);

    await maxField.fill("30");
    await maxField.press("Enter");
    await expect.poll(() => rangeInUrl(page)).toBe("271,303.15");
    await minField.fill("0");
    await minField.press("Enter");
    await expect.poll(() => rangeInUrl(page)).toBe("273.15,303.15");
    await expect(max).toHaveAttribute("aria-valuetext", "30 °C");
    await expect(bar.getByRole("img")).toHaveAttribute("aria-label", /0 to 30 degrees Celsius/);

    // a message quotes the typed unit
    await minField.fill("40");
    await minField.press("Enter");
    await expect(win.getByRole("alert")).toHaveText("Minimum must be less than maximum.");

    await win.getByRole("button", { name: "Close palette editor" }).click();
    const legend = await openLegend(page);
    // our own scale: the server's legend image has kelvin drawn into it
    await expect(legend.getByRole("img")).toHaveAttribute("aria-label", /0 to 30 degrees Celsius/);
    await expect(legend.locator("img")).toHaveCount(0);
    await expect(legend.locator("figcaption").first()).toHaveText(/°C/);

    // the unit is remembered in this browser, never in the URL
    expect(page.url()).not.toMatch(/unit|temp/i);
    await page.reload();
    await page.waitForFunction(() => Boolean((window as unknown as { __cw?: unknown }).__cw));
    const again = await openWindow(page, SST.title);
    await expect(again.getByRole("slider", { name: "Maximum" })).toHaveAttribute("aria-valuetext", "30 °C");
    expect(await rangeInUrl(page)).toBe("273.15,303.15");
    expect(page.url()).not.toMatch(/unit|temp/i);
  });

  test("an anomaly converts without the offset", async ({ page }) => {
    await openApp(page, query(ANOMALY.id));
    const win = await openWindow(page, ANOMALY.title);
    await expect(win.getByRole("slider", { name: "Maximum" })).toHaveAttribute("aria-valuetext", "5 °C");
    await win.getByRole("button", { name: /Fahrenheit/ }).click();
    await expect(win.locator('[data-field="min"]')).toHaveValue("-9");
    await expect(win.locator('[data-field="max"]')).toHaveValue("9");
    await win.locator('[data-field="max"]').fill("3.6");
    await win.locator('[data-field="max"]').press("Enter");
    await expect.poll(() => rangeInUrl(page)).toBe("-5,2");
  });

  test("a layer that is no temperature has no unit switch", async ({ page }) => {
    await openApp(page, query(WIND.id));
    const section = await openOnTheMap(page);
    await section.locator('button[data-tool="palette"]').first().click();
    const win = page.locator("cw-palette-window");
    await expect(win.getByRole("slider", { name: "Maximum" })).toBeVisible();
    await expect(win.getByRole("group", { name: "Temperature unit" })).toHaveCount(0);
  });

  test("passes an axe scan with the switch showing", async ({ page }) => {
    await openApp(page, query(SST.id));
    const win = await openWindow(page, SST.title);
    await win.getByRole("button", { name: /Celsius/ }).click();
    const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    const bad = res.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    await page.screenshot({ path: "test-results/temp-units-window.png" });
  });
});
