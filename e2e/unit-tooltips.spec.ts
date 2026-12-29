import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expandLegend, layerToggle, onTheMap, openApp, openOnTheMap } from "./helpers";

const SLA = "Sea Level Anomaly (NRT)"; // units "meters", shown "m"
const TIP = "#cw-unit-tip";
const RELAY = "https://relay.test/";
const tile = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));

async function setLayers(page: Page, ids: string[]) {
  await page.evaluate((list) => {
    (window as unknown as { __cw: { store: { update(f: (s: object) => object): void } } }).__cw.store.update(
      (s) => ({
        ...s,
        layers: list.map((id, i) => ({ uid: `u-${i}`, id, opacity: 1, visible: true })),
        selected: "u-0",
      }),
    );
  }, ids);
}

const unitIn = (scope: Locator) => scope.locator(".unit").first();

async function expectTip(page: Page, text: string) {
  await expect(page.locator(TIP)).toHaveText(text);
  await expect(page.locator(TIP)).toBeVisible();
}

async function hoverTip(page: Page, target: Locator, text: string, project: string) {
  await target.scrollIntoViewIfNeeded();
  if (project === "phone") await target.tap();
  else await target.hover();
  await expectTip(page, text);
}

test.describe("unit tooltips", () => {
  test("the layer list: units under the colour bar, dotted underline, tooltip names the unit", async ({
    page,
  }, info) => {
    await openApp(page);
    await setLayers(page, []);
    await page.keyboard.press("l");
    const panel = page.locator("cw-layers-panel");
    await panel.getByRole("searchbox").fill("sea level anomaly");
    await layerToggle(panel, SLA).click();
    const bar = panel.locator("ul.results cw-palette-bar").first();
    const unit = unitIn(bar);
    await expect(unit).toHaveText("m");
    const deco = await unit.evaluate((el) => {
      const c = getComputedStyle(el);
      return { line: c.textDecorationLine, style: c.textDecorationStyle, cursor: c.cursor };
    });
    expect(deco.line).toContain("underline");
    expect(deco.style).toBe("dotted");
    expect(deco.cursor).toBe("help");
    await expect(bar.getByRole("img")).toHaveAttribute("aria-label", /^Palette: .* meters$/);
    await hoverTip(page, unit, "meters", info.project.name);
    await page.screenshot({ path: "test-results/unit-tooltip-tree.png" });
    await page.keyboard.press("Escape");
    await expect(page.locator(TIP)).toBeHidden();
  });

  test("a Kelvin layer says kelvin; the tooltip hides when the pointer leaves", async ({ page }, info) => {
    test.skip(info.project.name === "phone", "mouse behaviour");
    await openApp(page);
    await setLayers(page, ["ghrsst-blended-ospo"]);
    const section = await openOnTheMap(page);
    const unit = unitIn(section.locator("cw-palette-bar"));
    await expect(unit).toHaveText("K");
    await hoverTip(page, unit, "kelvin", info.project.name);
    await page.mouse.move(5, 5);
    await expect(page.locator(TIP)).toBeHidden();
  });

  test("an On the map card: hover or tap on the units shows the tooltip and does not open the palette editor", async ({
    page,
  }, info) => {
    await openApp(page);
    await setLayers(page, ["sla", "ghrsst-blended-ospo"]);
    const section = await openOnTheMap(page);
    const bars = section.locator("cw-palette-bar");
    // draw order, top of the map first: the Kelvin layer was added last
    await hoverTip(page, unitIn(bars.nth(0)), "kelvin", info.project.name);
    await hoverTip(page, unitIn(bars.nth(1)), "meters", info.project.name);
    await expect(page.locator("cw-palette-window")).toHaveCount(0);
    // the colour strip itself still opens the editor
    await bars
      .nth(0)
      .getByRole("button", { name: /^Edit palette/ })
      .click();
    await expect(page.locator("cw-palette-window")).toBeVisible();
  });

  test("the legend: units caption has the tooltip and the image alt uses the full name", async ({
    page,
  }, info) => {
    await openApp(page);
    await setLayers(page, ["sla"]);
    await page.keyboard.press("Escape");
    const legend = await expandLegend(page);
    const chip = legend.locator("button.name").first();
    if ((await chip.getAttribute("aria-expanded")) !== "true") await chip.click();
    await expect(legend.locator("img")).toHaveAttribute("alt", `Colour scale for ${SLA} in meters`);
    await hoverTip(page, unitIn(legend.locator("figcaption")), "meters", info.project.name);
  });

  test("the palette editor: axis units and the Data range label", async ({ page }, info) => {
    await openApp(page);
    await setLayers(page, ["ghrsst-blended-ospo"]);
    const section = await openOnTheMap(page);
    await section.locator('button[data-tool="palette"]').click();
    const win = page.locator("cw-palette-window");
    await expect(win).toBeVisible();
    await hoverTip(page, unitIn(win.locator(".axis + .units, .units")), "kelvin", info.project.name);
    const range = win.locator("legend .unit");
    await hoverTip(page, range, "kelvin", info.project.name);
    await expect(win.getByRole("group", { name: /Data range/ })).toBeVisible();
  });

  test("the layer description panel: the Units value has the underline, tooltip and a full name for screen readers", async ({
    page,
  }, info) => {
    await page.route("**/cw/sites/default/files/**", (r) =>
      r.fulfill({ status: 200, contentType: "image/png", body: tile }),
    );
    await openApp(page, "?l=ghrsst-blended-ospo");
    const rail = page.getByRole("button", { name: "Active layers" });
    if ((await rail.getAttribute("aria-expanded")) !== "true") await rail.click();
    await page
      .locator("cw-active-section")
      .getByRole("button", { name: /^Layer description:/ })
      .click();
    const dialog = page.getByRole("dialog", { name: /Blended 5km Night/ });
    await expect(dialog).toBeVisible();
    const unit = unitIn(dialog.locator("dd", { has: page.locator(".unit") }));
    await expect(unit).toContainText("K");
    expect(await unit.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain("underline");
    await expect(unit.locator(".visually-hidden")).toHaveText(" (kelvin)");
    await hoverTip(page, unit, "kelvin", info.project.name);
  });

  test("the point value popup: units in the row have the tooltip and a full name for screen readers", async ({
    page,
  }, info) => {
    await page.route("**/config/app.json", async (route) => {
      const app = (await (await route.fetch()).json()) as { relay: { url: string | null } };
      app.relay.url = RELAY;
      await route.fulfill({ json: app });
    });
    await page.route(`${RELAY}**`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/xml",
        headers: { "access-control-allow-origin": "*" },
        body: `<?xml version="1.0"?><FeatureInfoResponse><FeatureInfo><time>2026-12-10T12:00:00.000Z</time><value>294.71</value></FeatureInfo></FeatureInfoResponse>`,
      }),
    );
    await openApp(page, "?v=-68,38,5&d=2026-12-10&l=ghrsst-blended-ospo");
    const box = (await page.locator("#map").boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const popup = page.getByRole("dialog", { name: /Details at/ });
    const own = popup.locator("tbody tr").first();
    await expect(own.locator(".value")).toHaveText("294.7");
    const unit = unitIn(own);
    await expect(unit).toContainText("K");
    await expect(unit.locator(".visually-hidden")).toHaveText(" (kelvin)");
    expect(await unit.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain("underline");
    await hoverTip(page, unit, "kelvin", info.project.name);
    const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(res.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });

  test("a unit without a glossary name gets no underline", async ({ page }) => {
    await openApp(page);
    await page.route("**/config/units.json", (r) =>
      r.fulfill({ json: { units: { Kelvin: { name: "kelvin" } } } }),
    );
    await page.reload();
    await page.waitForFunction(() => Boolean((window as unknown as { __cw?: unknown }).__cw));
    await setLayers(page, ["sla"]);
    const section = await openOnTheMap(page);
    await expect(section.locator("cw-palette-bar .units")).toHaveText("m");
    await expect(section.locator("cw-palette-bar .unit")).toHaveCount(0);
  });

  test("axe finds nothing serious with the tooltip open", async ({ page }, info) => {
    await openApp(page);
    await setLayers(page, ["sla"]);
    const section = await openOnTheMap(page);
    await hoverTip(page, unitIn(section.locator("cw-palette-bar")), "meters", info.project.name);
    await expect(onTheMap(page)).toBeVisible();
    const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(res.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });
});
