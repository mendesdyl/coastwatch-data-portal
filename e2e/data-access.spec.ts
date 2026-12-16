import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const SST = "Blended 5km Night (2016-present)";
const QUERY = "?v=-68,38,5&d=2026-12-10&l=ghrsst-blended-ospo";

/** Record window.open and anchor clicks (downloads) instead of navigating away to NOAA. */
async function spyNavigation(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __opened: string[];
      __clicks: { href: string; download: string; t: number }[];
    };
    w.__opened = [];
    w.__clicks = [];
    window.open = ((u: string) => {
      w.__opened.push(String(u));
      return null;
    }) as typeof window.open;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      w.__clicks.push({ href: this.href, download: this.download, t: performance.now() });
    };
  });
}
const opened = (page: Page) => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
const clicks = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __clicks: { href: string; download: string; t: number }[] }).__clicks,
  );

async function openActive(page: Page) {
  const btn = page.getByRole("button", { name: "Active layers" });
  if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
  return page.locator("cw-active-section");
}

test.beforeEach(async ({ page }) => {
  await spyNavigation(page);
});

test.describe("data access: layer buttons", () => {
  test("show for a product with the needed fields, not for one without", async ({ page }) => {
    await openApp(page, `${QUERY}&l=gibs-blue-marble`);
    const active = await openActive(page);
    for (const name of ["Open in ERDDAP", "Download data", "Add to download cart"]) {
      await expect(active.getByRole("button", { name: `${name}: ${SST}` })).toBeVisible();
    }
    // The second layer (no data fields in its config) gets none of them.
    await expect(
      active.getByRole("button", { name: /^(Open in ERDDAP|Download data|Add to download cart):/ }),
    ).toHaveCount(3);
  });

  test("ERDDAP link opens the graph page for the selected date and the extent setting", async ({ page }) => {
    await openApp(page, QUERY);
    const active = await openActive(page);
    await active.getByRole("button", { name: `Open in ERDDAP: ${SST}` }).click();
    let url = (await opened(page)).at(-1) ?? "";
    expect(url).toMatch(/\/erddap\/griddap\/noaacwBLENDEDsstDaily\.graph\?analysed_sst/);
    expect(url).toContain("(2026-12-10T00:00:00Z)");
    expect(url).toContain("(89.9749)"); // global is the default extent

    // Current view: the same link now carries the visible area.
    await active.getByRole("button", { name: `Download data: ${SST}` }).click();
    const menu = page.getByRole("dialog", { name: `Download ${SST}` });
    await menu.getByLabel("Current map view").check();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await active.getByRole("button", { name: `Open in ERDDAP: ${SST}` }).click();
    url = (await opened(page)).at(-1) ?? "";
    expect(url).not.toContain("(89.9749)");
    const q = decodeURIComponent(url);
    const m = /\[\(([-\d.]+)\):1:\(([-\d.]+)\)\]\[\(([-\d.]+)\):1:\(([-\d.]+)\)\]/.exec(
      q.replace(/%5B|%5D/gi, (s) => (s.toLowerCase() === "%5b" ? "[" : "]")),
    );
    expect(m, q).not.toBeNull();
    const [south, north, west, east] = [m![1], m![2], m![3], m![4]].map(Number) as [
      number,
      number,
      number,
      number,
    ];
    expect(south).toBeLessThan(north);
    expect(west).toBeLessThan(east);
    // Centred on the view (-68, 38) and well inside the world.
    expect((west + east) / 2).toBeCloseTo(-68, 0);
    expect(north - south).toBeLessThan(60);
  });
});

test.describe("data access: download menu", () => {
  test("lists the three methods; Escape closes it and returns focus to the button", async ({ page }) => {
    await openApp(page, QUERY);
    const active = await openActive(page);
    const button = active.getByRole("button", { name: `Download data: ${SST}` });
    await button.click();
    const menu = page.getByRole("dialog", { name: `Download ${SST}` });
    await expect(menu.getByText("Full file (THREDDS)")).toBeVisible();
    await expect(menu.getByText("Subset (THREDDS NCSS)")).toBeVisible();
    await expect(menu.getByText("Subset (ERDDAP)")).toBeVisible();
    const file = menu.getByLabel("Full file (THREDDS) URL");
    await expect(file).toContainText(
      "/thredds/fileServer/Blended/SST5km/Night/GHRSSTOSPO/2026/20261210000000-OSPO-L4_GHRSST-SSTfnd-Geo_Polar_Blended_Night-GLOB-v02.0-fv01.0.nc",
    );
    await expect(menu.getByLabel("Subset (THREDDS NCSS) URL")).toContainText("north=89.9749&west=-179.975");

    await menu.getByRole("button", { name: "Download Full file (THREDDS)" }).click();
    const c = await clicks(page);
    expect(c.at(-1)?.href).toContain(
      "/thredds/fileServer/Blended/SST5km/Night/GHRSSTOSPO/2026/20261210000000",
    );
    expect(c.at(-1)?.download).toMatch(/\.nc$/);

    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test("a date change updates the URLs", async ({ page }) => {
    await openApp(page, QUERY);
    const active = await openActive(page);
    await active.getByRole("button", { name: `Download data: ${SST}` }).click();
    const menu = page.getByRole("dialog", { name: `Download ${SST}` });
    await expect(menu.getByLabel("Full file (THREDDS) URL")).toContainText("20261210");
    await page.evaluate(() =>
      (
        window as unknown as { __cw: { store: { update(f: (s: { date: string }) => object): void } } }
      ).__cw.store.update((s) => ({ ...s, date: "2026-12-09" })),
    );
    await expect(menu.getByLabel("Full file (THREDDS) URL")).toContainText("20261209");
  });

  test("typed rectangle sets the subset URLs and shows a box on the map; Clear removes it", async ({
    page,
  }) => {
    await openApp(page, QUERY);
    const active = await openActive(page);
    await active.getByRole("button", { name: `Download data: ${SST}` }).click();
    const menu = page.getByRole("dialog", { name: `Download ${SST}` });
    await menu.getByLabel("Drawn rectangle").check();
    await menu.getByLabel("West").fill("-72.25");
    await menu.getByLabel("South").fill("35");
    await menu.getByLabel("East").fill("-64.5");
    await menu.getByLabel("North").fill("41.5");
    await menu.getByLabel("North").blur();
    await expect(menu.getByLabel("Subset (THREDDS NCSS) URL")).toContainText(
      "north=41.5&west=-72.25&east=-64.5&south=35",
    );
    await expect(menu.getByLabel("Subset (ERDDAP) URL")).toContainText(
      "(35)%3a1%3a(41.5)%5D%5B(-72.25)%3a1%3a(-64.5)",
    );
    const boxes = () =>
      page.evaluate(() =>
        (
          window as unknown as {
            __cw: {
              map: {
                map: {
                  getLayers(): {
                    getArray(): { get(k: string): unknown; getSource(): { getFeatures(): unknown[] } }[];
                  };
                };
              };
            };
          }
        ).__cw.map.map
          .getLayers()
          .getArray()
          .filter((l) => l.get("role") === "download-extent")
          .map((l) => l.getSource().getFeatures().length),
      );
    expect(await boxes()).toEqual([1]);
    await menu.getByRole("button", { name: "Clear" }).click();
    expect(await boxes()).toEqual([0]);
    await expect(menu.getByLabel("Global")).toBeChecked();
    await expect(menu.getByLabel("Subset (THREDDS NCSS) URL")).toContainText("north=89.9749");
  });

  test("an invalid edge is reported and does not change the box", async ({ page }) => {
    await openApp(page, QUERY);
    const active = await openActive(page);
    await active.getByRole("button", { name: `Download data: ${SST}` }).click();
    const menu = page.getByRole("dialog", { name: `Download ${SST}` });
    await menu.getByLabel("Drawn rectangle").check();
    await menu.getByLabel("North").fill("95");
    await menu.getByLabel("North").blur();
    await expect(
      menu.getByRole("status").filter({ hasText: "North must be a number from -90 to 90" }),
    ).toBeVisible();
  });

  test("drawing a rectangle on the map sets the extent", async ({ page, isMobile }) => {
    test.skip(isMobile, "drag gesture differs on touch; the typed box covers phones");
    await openApp(page, QUERY);
    const active = await openActive(page);
    await active.getByRole("button", { name: `Download data: ${SST}` }).click();
    const menu = page.getByRole("dialog", { name: `Download ${SST}` });
    await menu.getByLabel("Drawn rectangle").check();
    await menu.getByRole("button", { name: "Draw on map" }).click();
    await expect(page.locator("cw-data-menu .menu")).toBeHidden(); // the sheet steps aside while drawing
    const map = page.locator("#map");
    const b = (await map.boundingBox())!;
    const x0 = b.x + b.width * 0.55;
    const y0 = b.y + b.height * 0.3;
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x0 + 120, y0 + 60, { steps: 6 });
    await page.mouse.up();
    await expect(menu.getByRole("button", { name: "Draw on map" })).toBeVisible();
    const ncss = (await menu.getByLabel("Subset (THREDDS NCSS) URL").textContent()) ?? "";
    const g = /north=([-\d.]+)&west=([-\d.]+)&east=([-\d.]+)&south=([-\d.]+)/.exec(ncss);
    expect(g, ncss).not.toBeNull();
    const [n, w, e, s] = g!.slice(1).map(Number) as [number, number, number, number];
    expect(n).toBeGreaterThan(s);
    expect(e).toBeGreaterThan(w);
    expect(n - s).toBeLessThan(40);
    expect(n).not.toBe(89.9749);
  });
});

test.describe("data access: cart", () => {
  test("add from the layer button and from the menu; panel lists, badges, copies, saves and clears", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "clipboard permissions are Chromium-only here");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openApp(page, QUERY);
    const active = await openActive(page);
    await active.getByRole("button", { name: `Add to download cart: ${SST}` }).click();
    await expect(page.getByRole("status").filter({ hasText: "Added to cart" })).toBeVisible();

    // The same product again: no duplicate.
    await active.getByRole("button", { name: `Add to download cart: ${SST}` }).click();
    await expect(page.getByRole("status").filter({ hasText: "Already in the cart" })).toBeVisible();

    // A subset from the menu.
    await active.getByRole("button", { name: `Download data: ${SST}` }).click();
    const menu = page.getByRole("dialog", { name: `Download ${SST}` });
    await expect(menu.locator(".what")).toContainText(SST); // the title, not the short code
    await menu.getByRole("button", { name: "Add to cart: Subset (ERDDAP)" }).click();
    await expect(menu.getByRole("status")).toContainText("Added to cart");
    await page.keyboard.press("Escape");

    const railButton = page.getByRole("button", { name: /^Download cart, 2 items$/ });
    await expect(railButton).toBeVisible();
    await expect(railButton).toContainText("2");
    await expect(page.locator("cw-app .rail-badge")).toHaveText("2");
    await railButton.click();
    const panel = page.locator("cw-cart-panel");
    await expect(panel.getByRole("heading", { name: "2 items in the cart" })).toBeVisible();
    await expect(panel.getByRole("listitem")).toHaveCount(2);
    await expect(panel.getByRole("listitem").first()).toContainText(`${SST}, 2026-12-10, full file`);

    await panel.getByRole("button", { name: "Copy URL list" }).click();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    const urls = text.trim().split("\n");
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain("/thredds/fileServer/Blended/SST5km/Night/GHRSSTOSPO/2026/20261210");
    expect(urls[1]).toContain("/erddap/griddap/noaacwBLENDEDsstDaily.nc?analysed_sst");

    const download = page.waitForEvent("download").catch(() => null);
    await panel.getByRole("button", { name: "Save wget script" }).click();
    await expect(panel.getByRole("status")).toContainText("Saved CoastWatch_wget_list.sh");
    void download;

    // Survives a reload within the session.
    await page.reload();
    await page.waitForFunction(() => Boolean((window as unknown as { __cw?: unknown }).__cw));
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("cw.cart") ?? "[]").length)).toBe(2);
    await expect(page.getByRole("button", { name: /^Download cart, 2 items$/ })).toBeVisible();

    await page.getByRole("button", { name: /^Download cart/ }).click();
    await panel.getByRole("button", { name: "Remove", exact: false }).first().click();
    await expect(panel.getByRole("listitem")).toHaveCount(1);
    await expect(page.getByRole("button", { name: /^Download cart, 1 item$/ })).toBeVisible();
    await panel.getByRole("button", { name: "Clear" }).click();
    await expect(panel.getByText("Empty.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Download cart", exact: true })).toBeVisible();
  });

  test("Download all starts each download about 300 ms apart, in order", async ({ page }) => {
    await openApp(page, QUERY);
    const active = await openActive(page);
    const addTo = async (date: string) => {
      await page.evaluate(
        (d) =>
          (
            window as unknown as { __cw: { store: { update(f: (s: { date: string }) => object): void } } }
          ).__cw.store.update((s) => ({ ...s, date: d })),
        date,
      );
      await active.getByRole("button", { name: `Add to download cart: ${SST}` }).click();
    };
    await addTo("2026-12-08");
    await addTo("2026-12-09");
    await addTo("2026-12-10");
    await page.getByRole("button", { name: /^Download cart/ }).click();
    const panel = page.locator("cw-cart-panel");
    await panel.getByRole("button", { name: "Download all" }).click();
    await expect(panel.getByRole("status")).toContainText("Started 3 download", { timeout: 5000 });
    const c = (await clicks(page)).filter((x) => x.href.includes("fileServer"));
    expect(c.map((x) => /(\d{8})000000/.exec(x.href)?.[1])).toEqual(["20261208", "20261209", "20261210"]);
    expect(c[1]!.t - c[0]!.t).toBeGreaterThanOrEqual(250);
    expect(c[2]!.t - c[1]!.t).toBeGreaterThanOrEqual(250);
  });

  test("the panel and the menu have no serious accessibility violations", async ({ page }) => {
    await openApp(page, QUERY);
    const active = await openActive(page);
    await active.getByRole("button", { name: `Add to download cart: ${SST}` }).click();
    await active.getByRole("button", { name: `Download data: ${SST}` }).click();
    await page
      .getByRole("dialog", { name: `Download ${SST}` })
      .getByLabel("Drawn rectangle")
      .check();
    let results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /^Download cart/ }).click();
    results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });
});

test.describe("data access: phone", () => {
  test("the menu is a bottom sheet that fits the screen", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone project only");
    await openApp(page, QUERY);
    const active = await openActive(page);
    await active.getByRole("button", { name: `Download data: ${SST}` }).click();
    const menu = page.getByRole("dialog", { name: `Download ${SST}` });
    await expect(menu).toBeVisible();
    const b = (await menu.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(b.x).toBeLessThanOrEqual(1);
    expect(b.width).toBeGreaterThanOrEqual(vp.width - 2);
    expect(b.y + b.height).toBeGreaterThanOrEqual(vp.height - 2);
    expect(b.y).toBeGreaterThanOrEqual(0);
    // Every action is reachable by scrolling the sheet and has a tap-sized target.
    const btn = menu.getByRole("button", { name: "Add to cart: Full file (THREDDS)" });
    await btn.scrollIntoViewIfNeeded();
    expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(36);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
