import type { Page } from "@playwright/test";

/** What the CGI sends back: an unstyled fragment whose links call page functions that do not exist. */
export const CGI_HTML = `<html><body><div class="returns">2026-12-03 (337) 10:00:00&nbsp;--&nbsp;<a href="#" onClick="javascript:drawKML(5000)">Show spatial extent</a><br />NOAA-20 <a href="https://coastwatch.noaa.gov/data/g0.nc">NetCDF</a></div></body></html>`;

/** Answer the NOAA search CGI (a framed document request) with a fixture; returns the requested URLs. */
export async function routeCgi(page: Page): Promise<string[]> {
  const urls: string[] = [];
  await page.route(/\/cgi-bin\/cwn_L2\.cgi/, (route) => {
    urls.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "text/html", body: CGI_HTML });
  });
  return urls;
}
