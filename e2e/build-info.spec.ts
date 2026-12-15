import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

test.describe("build info", () => {
  test("Help shows the app version and never loads Google Tag Manager in tests", async ({ page }) => {
    const gtm: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("googletagmanager.com")) gtm.push(r.url());
    });
    await openApp(page, "?v=-68,23,3");
    await page.getByRole("button", { name: "Help", exact: true }).click();
    // e2e builds the "dev" channel; releases say "Version x.y.z (sha)".
    await expect(page.getByTestId("build-info")).toContainText(/\d+\.\d+\.\d+ \((?:[0-9a-f]{7}|unknown)\)/);
    expect(gtm).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.innerHTML.includes("googletagmanager"))).toBe(
      false,
    );
  });
});
