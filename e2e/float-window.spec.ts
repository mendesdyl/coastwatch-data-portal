import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openApp } from "./helpers";
import { routeCgi } from "./float-helpers";

const png = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));
const app = JSON.parse(readFileSync(new URL("../public/config/app.json", import.meta.url), "utf8")) as {
  ui: { windows: Record<string, { width: number; height: number; phoneHeight: string }> };
};
const QUERY = "?v=-68,38,5&d=2026-12-10&l=ghrsst-blended-ospo";
const SST = "Blended 5km Night (2016-present)";
const TITLE = "Level-1/2 results";

async function openPanel(page: Page) {
  const btn = page.getByRole("button", { name: "Level-1/2 search" });
  if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
  return page.locator("cw-l2-panel");
}

async function search(page: Page) {
  const panel = await openPanel(page);
  await panel.getByLabel("Longitude").fill("-70.5");
  await panel.getByLabel("Latitude").fill("40.2");
  await panel.getByLabel("Spacecraft").selectOption({ label: "NOAA-20" });
  await panel.getByRole("radio", { name: "SST" }).check();
  const btn = panel.getByRole("button", { name: "Search", exact: true });
  await btn.click();
  return btn;
}

const l2 = (page: Page) => page.getByRole("dialog", { name: TITLE });
const box = async (loc: ReturnType<Page["locator"]>) => {
  const b = await loc.boundingBox();
  if (!b) throw new Error("no box");
  return b;
};

async function dragTitle(page: Page, win: ReturnType<typeof l2>, title: string, dx: number, dy: number) {
  const t = await box(win.getByRole("heading", { name: title }));
  const x = t.x + t.width / 2;
  const y = t.y + t.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

test.describe("L1/L2 results window", () => {
  test("Search without a relay opens a window with a sandboxed iframe of the CGI URL", async ({ page }) => {
    const hits = await routeCgi(page);
    await openApp(page, QUERY);
    await search(page);
    const win = l2(page);
    await expect(win).toBeVisible();
    const frame = page.locator("cw-l2-results iframe");
    const src = (await frame.getAttribute("src")) ?? "";
    expect(src).toBe(
      "https://coastwatch.noaa.gov/cgi-bin/cwn_L2.cgi?shape=POINT(-70.500 40.200)&offset=0&sensor=VIIRS_nrt&satellite=NOAA-20&product=sst&from_date=2026-12-10&to_date=2026-12-10",
    );
    await expect(frame).toHaveAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox");
    await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
    await expect(frame).toHaveAttribute("title", /NOAA/);
    await expect(page.locator("cw-l2-results [data-role=as-is]")).toContainText("as-is");
    await expect(
      page.locator("cw-l2-results").getByRole("link", { name: "Open in new tab" }),
    ).toHaveAttribute("href", src);
    await expect(page.locator("cw-l2-results [data-role=loading]")).toHaveCount(0); // loaded
    await expect(page.frameLocator("iframe[title*=NOAA]").getByText("Show spatial extent")).toBeVisible();
    expect(hits.length).toBeGreaterThan(0);
  });

  test("a second search reuses the open window", async ({ page }, info) => {
    test.skip(info.project.name === "phone", "the sheet covers the form on phones; close it first");
    await routeCgi(page);
    await openApp(page, QUERY);
    await search(page);
    await expect(l2(page)).toBeVisible();
    const panel = await openPanel(page);
    await panel.getByLabel("From").fill("2026-12-05");
    await panel.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.locator("cw-l2-results")).toHaveCount(1);
    await expect(page.locator("cw-l2-results iframe")).toHaveAttribute("src", /from_date=2026-12-05/);
  });

  test("size and first position come from app.json", async ({ page }, info) => {
    test.skip(info.project.name === "phone", "desktop windows only");
    await routeCgi(page);
    await openApp(page, QUERY);
    await search(page);
    const b = await box(l2(page));
    const cfg = app.ui.windows.l2results!;
    expect(Math.round(b.width)).toBe(cfg.width);
    expect(Math.round(b.height)).toBe(cfg.height);
    const vw = page.viewportSize()!.width;
    expect(b.x + b.width / 2).toBeCloseTo(vw / 2, 0); // anchor: "center"
  });

  test("dragging the title bar moves it, and it stays inside the viewport", async ({ page }, info) => {
    test.skip(info.project.name === "phone", "no dragging on phones");
    await routeCgi(page);
    await openApp(page, QUERY);
    await search(page);
    const win = l2(page);
    const before = await box(win);
    await dragTitle(page, win, TITLE, -120, 60);
    const after = await box(win);
    expect(Math.round(after.x - before.x)).toBe(-120);
    expect(Math.round(after.y - before.y)).toBe(60);

    const vp = page.viewportSize()!;
    await dragTitle(page, win, TITLE, 3000, 3000); // far past the bottom-right
    let b = await box(win);
    expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 0.5);
    expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 0.5);
    await dragTitle(page, win, TITLE, -3000, -3000);
    b = await box(win);
    expect(b.x).toBeGreaterThanOrEqual(-0.5);
    expect(b.y).toBeGreaterThanOrEqual(-0.5);

    // Shrinking the browser pulls it back in.
    await page.mouse.move(0, 0);
    await dragTitle(page, win, TITLE, 3000, 3000);
    await page.setViewportSize({ width: 700, height: 500 });
    await expect
      .poll(async () => {
        const r = await box(win);
        return r.x + r.width <= 700.5 && r.y + r.height <= 500.5;
      })
      .toBe(true);
  });

  test("arrow keys move it (Shift = bigger), Alt+arrows resize, Esc closes and returns focus", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "phone", "no dragging on phones");
    await routeCgi(page);
    await openApp(page, QUERY);
    const trigger = await search(page);
    const win = l2(page);
    const title = win.getByRole("heading", { name: TITLE });
    await expect(title).toBeFocused(); // focus moved into the window
    const before = await box(win);
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowDown");
    let b = await box(win);
    expect(Math.round(b.x - before.x)).toBe(-20);
    expect(Math.round(b.y - before.y)).toBe(10);
    await page.keyboard.press("Shift+ArrowLeft");
    b = await box(win);
    expect(Math.round(b.x - before.x)).toBe(-70);
    await page.keyboard.press("Alt+ArrowRight");
    const wide = await box(win);
    expect(Math.round(wide.width - before.width)).toBe(10);
    for (let i = 0; i < 10; i++) await page.keyboard.press("Shift+ArrowUp");
    expect((await box(win)).y).toBeGreaterThanOrEqual(0);

    await page.keyboard.press("Escape");
    await expect(win).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test("the close button works, and the position is remembered for the session", async ({ page }, info) => {
    test.skip(info.project.name === "phone", "no dragging on phones");
    await routeCgi(page);
    await openApp(page, QUERY);
    await search(page);
    const win = l2(page);
    await dragTitle(page, win, TITLE, -200, 40);
    const moved = await box(win);
    await win.getByRole("button", { name: "Close Level-1/2 results" }).click();
    await expect(win).toHaveCount(0);
    const panel = await openPanel(page);
    await panel.getByRole("button", { name: "Search", exact: true }).click();
    const again = await box(l2(page));
    expect(Math.round(again.x)).toBe(Math.round(moved.x));
    expect(Math.round(again.y)).toBe(Math.round(moved.y));
  });

  test("clicking a window brings it to the front", async ({ page }, info) => {
    test.skip(info.project.name === "phone", "no overlapping windows on phones");
    await routeCgi(page);
    await page.route("**/coastwatch.noaa.gov/erddap/**", (r) =>
      r.fulfill({ status: 200, contentType: "image/png", body: png }),
    );
    await openApp(page, QUERY);
    await search(page);
    await page.getByRole("button", { name: "Active layers" }).click();
    await page
      .locator("cw-active-section")
      .getByRole("button", { name: `Time series at a point: ${SST}` })
      .click();
    const ts = page.getByRole("dialog", { name: `Time series: ${SST}` });
    await expect(ts).toBeVisible();
    // Slide the L1/L2 window left so both titles are reachable, then put it on top by clicking its title.
    await dragTitle(page, l2(page), TITLE, -270, 0);
    await l2(page).getByRole("heading", { name: TITLE }).click();
    const z = (sel: string) =>
      page.evaluate((s) => Number(document.querySelector<HTMLElement>(s)?.style.zIndex), sel);
    expect(await z("cw-l2-results")).toBeGreaterThan(await z("cw-timeseries"));
    await ts.getByRole("heading", { name: /^Time series/ }).click();
    expect(await z("cw-timeseries")).toBeGreaterThan(await z("cw-l2-results"));
  });

  test("on a phone it is a bottom sheet from config, and does not drag", async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "phone project only");
    await routeCgi(page);
    await openApp(page, QUERY);
    await search(page);
    const win = l2(page);
    await expect(win).toBeVisible();
    await page.waitForTimeout(300); // slide-in
    const vp = page.viewportSize()!;
    const b = await box(win);
    expect(Math.round(b.x)).toBe(0);
    expect(Math.round(b.width)).toBe(vp.width);
    expect(Math.round(b.y + b.height)).toBe(vp.height);
    const vh = Number.parseFloat(app.ui.windows.l2results!.phoneHeight) / 100;
    expect(Math.abs(b.height - vp.height * vh)).toBeLessThan(2);
    await dragTitle(page, win, TITLE, 0, -150);
    expect(Math.round((await box(win)).y)).toBe(Math.round(b.y));
  });

  test("axe: no serious violations", async ({ page }) => {
    await routeCgi(page);
    await openApp(page, QUERY);
    await search(page);
    await expect(l2(page)).toBeVisible();
    await expect(page.locator("cw-l2-results [data-role=loading]")).toHaveCount(0);
    await page.waitForTimeout(400);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });
});

test.describe("time-series window", () => {
  async function openTool(page: Page) {
    await page.route("**/coastwatch.noaa.gov/erddap/**", (r) =>
      r.fulfill({ status: 200, contentType: "image/png", body: png }),
    );
    await openApp(page, QUERY);
    const btn = page.getByRole("button", { name: "Active layers" });
    if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
    await page
      .locator("cw-active-section")
      .getByRole("button", { name: `Time series at a point: ${SST}` })
      .click();
    const win = page.getByRole("dialog", { name: `Time series: ${SST}` });
    await expect(win).toBeVisible();
    return win;
  }

  test("is sized from app.json and can be dragged and moved with the keyboard", async ({ page }, info) => {
    test.skip(info.project.name === "phone", "no dragging on phones");
    const win = await openTool(page);
    const before = await box(win);
    const cfg = app.ui.windows.timeseries!;
    expect(Math.round(before.width)).toBe(cfg.width);
    await dragTitle(page, win, `Time series: ${SST}`, -150, 30);
    const after = await box(win);
    expect(Math.round(after.x - before.x)).toBe(-150);
    expect(Math.round(after.y - before.y)).toBe(30);
    await win.getByRole("heading", { name: /^Time series/ }).focus();
    await page.keyboard.press("ArrowRight");
    expect(Math.round((await box(win)).x - after.x)).toBe(10);
  });

  test("on a phone it is a bottom sheet", async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "phone project only");
    const win = await openTool(page);
    await page.waitForTimeout(300);
    const vp = page.viewportSize()!;
    const b = await box(win);
    expect(Math.round(b.width)).toBe(vp.width);
    expect(Math.round(b.y + b.height)).toBe(vp.height);
  });

  test("axe: no serious violations", async ({ page }) => {
    await openTool(page);
    await page.waitForTimeout(400);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });
});
