import { expect, test, type Page } from "@playwright/test";
import { mockImagery, mockThredds, openApp } from "./helpers";

// Fixed clock: now is 2026-12-14 12:34 UTC (day of year 348).
const NOW = "2026-12-14T12:34:00Z";
type S = { date: string; time: string | null };
const st = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __cw: { store: { get(): unknown } } }).__cw.store.get(),
  ) as Promise<S>;
const search = (page: Page) => new URL(page.url()).search;

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(NOW) });
  // A deterministic snapshot: GOES-19 newest slot 12:10 today, ABI G19 hourly 10:00.
  await page.route("**/snapshots/latest.json", (r) =>
    r.fulfill({
      json: {
        generated: NOW,
        layers: {
          "tc-goes19": { latest: "2026-12-14", latestTime: "12:10" },
          "acspog19-abil3-c": { latest: "2026-12-14", latestTime: "10:00" },
        },
      },
    }),
  );
});

const GOES = "oceanwatch.aoml.noaa.gov/GOES19_TRUECOLOR/";
const goesSlots = (urls: string[]) => [
  ...new Set(urls.filter((u) => u.includes(GOES)).map((u) => /TRUECOLOR\/(\d+)\//.exec(u)![1])),
];

test("a 10-minute layer shows hour and minute controls and steps by 10 minutes", async ({ page }) => {
  const urls = await mockImagery(page);
  await openApp(page, "?l=tc-goes19&d=2026-12-10T12:00Z");
  await expect(page.getByLabel("Hour (UTC)")).toHaveValue("12");
  await expect(page.getByLabel("Minute (UTC)")).toHaveValue("00");
  await expect(page.getByLabel("Minute (UTC)").locator("option")).toHaveCount(6);
  await page.getByRole("button", { name: "Next date" }).click();
  await expect(page.getByLabel("Minute (UTC)")).toHaveValue("10");
  expect(await st(page)).toMatchObject({ date: "2026-12-10", time: "12:10" });
  await expect.poll(() => search(page)).toContain("d=2026-12-10T12:10Z");
  await expect.poll(() => goesSlots(urls)).toContain("20263441210");
  // [ steps back, and crossing the hour works.
  await page.locator("#map").click();
  await page.keyboard.press("[");
  await page.keyboard.press("[");
  expect((await st(page)).time).toBe("11:50");
  await expect(page.getByLabel("Hour (UTC)")).toHaveValue("11");
  await expect.poll(() => goesSlots(urls)).toContain("20263441150");
});

test("picking the hour and minute sets the time and keeps it in the URL", async ({ page }) => {
  await openApp(page, "?l=tc-goes19&d=2026-12-10T12:00Z");
  await page.getByLabel("Hour (UTC)").selectOption("03");
  await page.getByLabel("Minute (UTC)").selectOption("40");
  expect((await st(page)).time).toBe("03:40");
  await expect.poll(() => search(page)).toContain("d=2026-12-10T03:40Z");
  await page.reload();
  await expect(page.getByLabel("Hour (UTC)")).toHaveValue("03");
  await expect(page.getByLabel("Minute (UTC)")).toHaveValue("40");
});

test("an hourly product shows an hour control only and requests the hour's file", async ({ page }) => {
  const urls = await mockThredds(page);
  await openApp(page, "?l=acspog19-abil3-c&d=2026-12-10T12:00Z");
  await expect(page.getByLabel("Hour (UTC)")).toBeEnabled();
  await expect(page.getByLabel("Minute (UTC)")).toHaveCount(0);
  await page.getByRole("button", { name: "Next date" }).click();
  expect((await st(page)).time).toBe("13:00");
  await expect.poll(() => urls.some((u) => u.includes("/2026/344/2026121013"))).toBe(true);
  expect(urls.some((u) => u.includes("/2026/344/2026121012"))).toBe(true);
});

test("never goes past now: the newest slot is the last one, later hours and minutes are disabled", async ({
  page,
}) => {
  await openApp(page, "?l=tc-goes19&d=2026-12-14T12:20Z");
  const next = page.getByRole("button", { name: "Next date" });
  await expect(next).toBeEnabled();
  await next.click();
  expect((await st(page)).time).toBe("12:30"); // 12:34 now → newest 10-minute slot
  await expect(next).toBeDisabled();
  await page.locator("#map").click();
  await page.keyboard.press("]");
  expect((await st(page)).time).toBe("12:30");
  await expect(page.getByLabel("Hour (UTC)").locator("option[value='13']")).toBeDisabled();
  await expect(page.getByLabel("Hour (UTC)").locator("option[value='12']")).toBeEnabled();
  await expect(page.getByLabel("Minute (UTC)").locator("option[value='40']")).toBeDisabled();
});

test("a future time or date in the URL is clamped and snapped to a slot", async ({ page }) => {
  await openApp(page, "?l=tc-goes19&d=2026-12-14T23:50Z");
  // 23:50 is in the future: it becomes the newest 10-minute slot (12:34 now → 12:30).
  expect(await st(page)).toMatchObject({ date: "2026-12-14", time: "12:30" });
  await expect(page.getByRole("button", { name: "Next date" })).toBeDisabled();
  await openApp(page, "?l=tc-goes19&d=2030-01-01T10:07Z");
  const s = await st(page);
  expect(s.date).toBe("2026-12-14");
  expect(`${s.date}T${s.time ?? "00:00"}` <= "2026-12-14T12:34").toBe(true);
});

test("a fresh load starts at the layer's latest slot, not 00:00", async ({ page }) => {
  await openApp(page, "?l=tc-goes19");
  expect(await st(page)).toMatchObject({ date: "2026-12-14", time: "12:10" });
  await expect.poll(() => search(page)).toContain("d=2026-12-14T12:10Z");
  // Without a snapshot entry it falls back to now minus the lag (60 min), snapped: 11:30.
  await page.route("**/snapshots/latest.json", (r) => r.fulfill({ json: { generated: NOW, layers: {} } }));
  await openApp(page, "?l=tc-goes19");
  expect(await st(page)).toMatchObject({ date: "2026-12-14", time: "11:30" });
});

test("daily layers leave the time controls enabled; the chosen time survives adding a sub-daily layer; the finest step wins", async ({
  page,
}) => {
  await openApp(page, "?l=ghrsst-blended-ospo&d=2026-12-12");
  const hour = page.getByLabel("Hour (UTC)");
  const minute = page.getByLabel("Minute (UTC)");
  await expect(hour).toBeEnabled();
  await expect(minute).toBeEnabled();
  await expect(hour.locator("option")).toHaveCount(24);
  await expect(minute.locator("option")).toHaveText(["00", "10", "20", "30", "40", "50"]);
  await expect(hour).toHaveAttribute("title", /used by hourly and 10-minute layers/);
  // Pick 09:20 with only a daily layer: it is stored (and written to the URL).
  await hour.selectOption("09");
  await minute.selectOption("20");
  expect(await st(page)).toMatchObject({ date: "2026-12-12", time: "09:20" });
  await expect.poll(() => search(page)).toContain("d=2026-12-12T09:20Z");
  // Add the 10-minute layer from the Layers panel: the chosen time is still 09:20.
  const layersBtn = page.getByRole("button", { name: "Layers", exact: true });
  if ((await layersBtn.getAttribute("aria-expanded")) !== "true") await layersBtn.click();
  await page.locator("cw-layers-panel").getByRole("searchbox").fill("GOES-19 ABI True Color (10 min)");
  await page.getByLabel("GOES-19 ABI True Color (10 min)", { exact: true }).check();
  expect(await st(page)).toMatchObject({ date: "2026-12-12", time: "09:20" });
  await expect(page.getByLabel("Hour (UTC)")).toBeEnabled();
  await expect(page.getByLabel("Minute (UTC)")).toBeEnabled();
  await page.keyboard.press("Escape"); // the drawer covers the bar on phones
  await page.getByRole("button", { name: "Next date" }).click();
  expect(await st(page)).toMatchObject({ date: "2026-12-12", time: "09:30" });
});

test("on today the later hours and minutes stay disabled even with only a daily layer", async ({ page }) => {
  await openApp(page, "?l=ghrsst-blended-ospo&d=2026-12-14");
  await expect(page.getByLabel("Hour (UTC)").locator("option[value='13']")).toBeDisabled();
  await expect(page.getByLabel("Hour (UTC)").locator("option[value='12']")).toBeEnabled();
  await page.getByLabel("Hour (UTC)").selectOption("12");
  await expect(page.getByLabel("Minute (UTC)").locator("option[value='40']")).toBeDisabled();
  await expect(page.getByLabel("Minute (UTC)").locator("option[value='30']")).toBeEnabled();
});

test("the time controls fit a 390 px wide screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await openApp(page, "?l=tc-goes19&d=2026-12-10T12:00Z");
  const box = await page.locator("cw-datebar .bar").boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  for (const label of ["Hour (UTC)", "Minute (UTC)", "Previous date", "Next date"]) {
    const b = await page.getByLabel(label).boundingBox();
    expect(b, label).not.toBeNull();
    expect(b!.x + b!.width, label).toBeLessThanOrEqual(390);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
