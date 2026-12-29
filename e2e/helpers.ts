import { expect, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const tile = readFileSync(new URL("./fixtures/sst-tile.png", import.meta.url));
const mocked = new WeakMap<Page, string[]>();

/**
 * Answer every THREDDS WMS tile request with a fixture PNG, so e2e never depends on NOAA being up.
 * Returns the list of requested URLs (live array). Safe to call twice per page.
 */
export async function mockThredds(page: Page): Promise<string[]> {
  const known = mocked.get(page);
  if (known) return known;
  const urls: string[] = [];
  mocked.set(page, urls);
  await page.route("**/coastwatch.noaa.gov/thredds/wms/**", (route) => {
    urls.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "image/png", body: tile });
  });
  return urls;
}

const imageryMocked = new WeakMap<Page, string[]>();

/**
 * Answer OCView (star) and GOES (oceanwatch) tile requests with a fixture PNG for tiles whose
 * column is even and 404 for the rest, like the real sparse grid. Returns the requested URLs (live
 * array). The star host is CORS-enabled in app.json, so its responses carry the CORS header.
 */
export async function mockImagery(page: Page): Promise<string[]> {
  const known = imageryMocked.get(page);
  if (known) return known;
  const urls: string[] = [];
  imageryMocked.set(page, urls);
  const handler = (route: import("@playwright/test").Route) => {
    const url = route.request().url();
    urls.push(url);
    const m = /\/(?:(\d+)_(\d+)|(\d+)\/(\d+))\.png$/.exec(url);
    const col = Number(m?.[2] ?? m?.[3] ?? 0);
    if (col % 2 === 1) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({
      status: 200,
      contentType: "image/png",
      headers: { "access-control-allow-origin": "*" },
      body: tile,
    });
  };
  await page.route("**/www.star.nesdis.noaa.gov/socd/mecb/color/ocview/**", handler);
  await page.route("**/oceanwatch.aoml.noaa.gov/GOES*_TRUECOLOR/**", handler);
  return urls;
}

/** The services that stand in for a layer whose own source fails (`fallbacks` in the layer config). */
const STAND_INS = new RegExp(
  "^https://(([\\w.-]+\\.)?(" +
    [
      "marine\\.copernicus\\.eu",
      "gibs\\.earthdata\\.nasa\\.gov",
      "pae-paha\\.pacioos\\.hawaii\\.edu",
      "gis\\.nnvl\\.noaa\\.gov",
      "thredds\\.ucar\\.edu",
      "polarwatch\\.noaa\\.gov",
      "coastwatch\\.pfeg\\.noaa\\.gov",
    ].join("|") +
    ")/|coastwatch\\.noaa\\.gov/erddap/griddap/noaacweddy|cwcgom\\.aoml\\.noaa\\.gov/thredds/wms/(UOHC|GOES19SST))",
);

/**
 * No stand-in service has the day asked for (Copernicus really answers 400), so a layer that fails on its
 * own source ends up without data and no test reaches these servers. Routed on the context: a test's own
 * `page.route` wins, whichever comes first.
 */
async function closeStandIns(page: Page): Promise<void> {
  await page
    .context()
    .route(STAND_INS, (route) =>
      route.fulfill({ status: 400, headers: { "access-control-allow-origin": "*" }, body: "" }),
    );
}

/**
 * Answer coverage.json (which sources are gone, other services' dates) with `body`, empty by default, so no
 * test depends on what the last snapshot run found. Routed on the page when a test calls it, which wins.
 */
export async function mockCoverage(
  on: Page | ReturnType<Page["context"]>,
  body: { down?: Record<string, unknown>; sources?: Record<string, unknown> } = {},
): Promise<void> {
  await on.route("**/snapshots/coverage.json", (route) =>
    route.fulfill({ json: { generated: "2026-12-14T09:00:00Z", down: {}, sources: {}, ...body } }),
  );
}

/** A live ERDDAP value or coverage request is never made: unless a test answers it (page.route), it is a 404. */
async function closeErddapJsonp(page: Page): Promise<void> {
  await page.context().route(/\/erddap\/.*[?&]\.jsonp=/, (route) => route.fulfill({ status: 404, body: "" }));
}

export interface JsonpTable {
  columnNames: string[];
  columnUnits?: (string | null)[];
  rows: (string | number | null)[][];
}

/** Answer ERDDAP's JSONP requests matching `url` with `table(requestUrl)`; null answers 404. Returns the URLs. */
export async function mockJsonp(
  page: Page,
  table: (url: string) => JsonpTable | null,
  url: string | RegExp = /\/erddap\/.*[?&]\.jsonp=/,
): Promise<string[]> {
  const urls: string[] = [];
  await page.route(url, (route) => {
    const asked = route.request().url();
    urls.push(asked);
    const t = table(asked);
    if (!t) return route.fulfill({ status: 404, body: "" });
    const name = /[?&]\.jsonp=(\w+)/.exec(asked)![1];
    return route.fulfill({
      contentType: "application/javascript",
      body: `${name}(${JSON.stringify({ table: t })})`,
    });
  });
  return urls;
}

/** ERDDAP's answer for one SST point. */
export const sstPoint = (
  value: number | null,
  units = "kelvin",
  time = "2026-12-10T12:00:00Z",
): JsonpTable => ({
  columnNames: ["time", "latitude", "longitude", "analysed_sst"],
  columnUnits: ["UTC", "degrees_north", "degrees_east", units],
  rows: [[time, 38.025, -67.975, value]],
});

/** Open the app and wait until the shell is mounted and the map has rendered once. */
export async function openApp(page: Page, query = ""): Promise<void> {
  await mockThredds(page);
  await mockImagery(page);
  await closeStandIns(page);
  await closeErddapJsonp(page);
  await mockCoverage(page.context());
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`/${query}`);
  await page.waitForFunction(() => Boolean((window as unknown as { __cw?: unknown }).__cw));
  await waitForRender(page);
  expect(errors, "uncaught page errors").toEqual([]);
}

/** Resolve on the next OpenLayers rendercomplete (all visible tiles loaded or failed). */
export async function waitForRender(page: Page, timeout = 20_000): Promise<void> {
  await page.evaluate(
    (ms) =>
      new Promise<void>((resolve, reject) => {
        const { map } = (window as unknown as { __cw: { map: { map: import("ol/Map").default } } }).__cw.map;
        const t = setTimeout(() => reject(new Error("map did not finish rendering")), ms);
        map.once("rendercomplete", () => {
          clearTimeout(t);
          resolve();
        });
        map.render();
      }),
    timeout,
  );
}

/**
 * Fraction of sampled canvas pixels that are painted (non-transparent and not the page background).
 * Only meaningful when every visible layer is CORS-enabled (otherwise the canvas is tainted).
 */
export async function paintedFraction(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvases = [...document.querySelectorAll<HTMLCanvasElement>("#map canvas")];
    let painted = 0;
    let total = 0;
    for (const c of canvases) {
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx || !c.width || !c.height) continue;
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < data.length; i += 4 * 97) {
        total++;
        if ((data[i + 3] ?? 0) > 0) painted++;
      }
    }
    return total ? painted / total : 0;
  });
}

export async function state(page: Page) {
  return page.evaluate(() =>
    (window as unknown as { __cw: { store: { get(): unknown } } }).__cw.store.get(),
  ) as Promise<{
    date: string;
    dateEnd: string | null;
    time: string | null;
    basemap: string;
    layers: { id: string; uid: string }[];
    view: { center: [number, number]; zoom: number };
  }>;
}

/** Show the date bar's To control (the calendar button) if it is hidden; returns the To input. */
export async function openTo(page: Page) {
  const toggle = page.locator("cw-datebar .to-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  return page.getByLabel("To", { exact: true });
}

/** Expand the legend if it is collapsed (it loads collapsed, see app.json ui.legend.startCollapsed). Returns the legend locator. */
export async function expandLegend(page: Page) {
  const legend = page.locator("cw-legend");
  const toggle = legend.getByRole("button", { name: /^Legend/ }).first();
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  return legend;
}

/** The view toggle of a layer row in the Layers panel (an `aria-pressed` button, "Show {title} on map"). */
export function layerToggle(scope: Locator | Page, title: string, includeHidden = false): Locator {
  return scope.getByRole("button", { name: `Show ${title} on map`, exact: true, includeHidden });
}

/** Turn a layer on or off through its toggle, and wait for aria-pressed to follow. */
export async function setLayer(scope: Locator | Page, title: string, on: boolean): Promise<void> {
  const btn = layerToggle(scope, title);
  if ((await btn.getAttribute("aria-pressed")) !== String(on)) await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", String(on));
}

/** The "On the map" section at the bottom of the Layers panel. */
export const onTheMap = (page: Page) => page.locator("cw-active-section");

/**
 * Make sure the "On the map" section is open (via the Active layers rail button when the drawer is
 * not showing it, then its own toggle). Returns the section locator.
 */
export async function openOnTheMap(page: Page) {
  const sec = onTheMap(page);
  const toggle = sec.locator("button.toggle");
  if (!(await toggle.isVisible())) await page.getByRole("button", { name: /^Active layers/ }).click();
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  return sec;
}
