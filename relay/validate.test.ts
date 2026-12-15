import { describe, expect, it } from "vitest";
import {
  DEFAULT_HOSTS,
  MAX_BYTES,
  allowedHosts,
  checkTarget,
  corsHeaders,
  corsOrigin,
  methodAllowed,
  parseList,
  tooLarge,
} from "./validate.js";

const hosts = allowedHosts();
const ok = (u: string) => checkTarget(u, hosts);
const refused = (u: string | null) => {
  const r = checkTarget(u, hosts);
  return r.ok ? null : r.status;
};

describe("relay target validation", () => {
  it("accepts https URLs on the allow-list", () => {
    for (const h of DEFAULT_HOSTS) expect(ok(`https://${h}/erddap/griddap/x.json?a=1`).ok).toBe(true);
    const r = ok("https://COASTWATCH.NOAA.GOV/thredds/wms/x?REQUEST=GetFeatureInfo");
    expect(r.ok && r.url.hostname).toBe("coastwatch.noaa.gov");
  });
  it("refuses a missing, malformed or non-https url", () => {
    expect(refused(null)).toBe(400);
    expect(refused("")).toBe(400);
    expect(refused("not a url")).toBe(400);
    expect(refused("http://coastwatch.noaa.gov/x")).toBe(400);
    expect(refused("ftp://coastwatch.noaa.gov/x")).toBe(400);
    expect(refused("file:///etc/passwd")).toBe(400);
    expect(refused("//coastwatch.noaa.gov/x")).toBe(400);
  });
  it("refuses hosts that are not listed, including look-alikes", () => {
    expect(refused("https://example.com/")).toBe(403);
    expect(refused("https://coastwatch.noaa.gov.evil.example/")).toBe(403);
    expect(refused("https://evilcoastwatch.noaa.gov/")).toBe(403);
    expect(refused("https://sub.coastwatch.noaa.gov/")).toBe(403);
    expect(refused("https://coastwatch.noaa.gov@evil.example/")).toBe(400);
    expect(refused("https://evil.example/?u=https://coastwatch.noaa.gov/")).toBe(403);
  });
  it("refuses credentials, odd ports and IP literals", () => {
    expect(refused("https://user:pw@coastwatch.noaa.gov/")).toBe(400);
    expect(refused("https://coastwatch.noaa.gov:8443/")).toBe(403);
    expect(ok("https://coastwatch.noaa.gov:443/x").ok).toBe(true);
    expect(refused("https://127.0.0.1/")).toBe(403);
    expect(refused("https://[::1]/")).toBe(403);
    expect(refused("https://169.254.169.254/latest/meta-data")).toBe(403);
  });
  it("refuses very long URLs", () => {
    expect(refused(`https://coastwatch.noaa.gov/${"a".repeat(5000)}`)).toBe(414);
  });
  it("adds hosts from ALLOWED_HOSTS to the defaults", () => {
    const extra = allowedHosts(" Extra.Example.org, other.test ");
    expect(extra).toContain("extra.example.org");
    expect(extra).toContain("coastwatch.noaa.gov");
    expect(checkTarget("https://other.test/x", extra).ok).toBe(true);
    expect(parseList(undefined)).toEqual([]);
  });
});

describe("relay methods, CORS and size", () => {
  it("allows only GET and HEAD to fetch", () => {
    expect(methodAllowed("GET")).toBe(true);
    expect(methodAllowed("HEAD")).toBe(true);
    for (const m of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) expect(methodAllowed(m)).toBe(false);
  });
  it("defaults to any origin, else echoes a listed origin and refuses the rest", () => {
    expect(corsOrigin("https://a.test", [])).toBe("*");
    expect(corsOrigin(null, ["*"])).toBe("*");
    expect(corsOrigin("https://a.test", ["https://a.test"])).toBe("https://a.test");
    expect(corsOrigin("https://b.test", ["https://a.test"])).toBeNull();
    expect(corsOrigin(null, ["https://a.test"])).toBeNull();
    expect(corsHeaders("*")["Access-Control-Allow-Origin"]).toBe("*");
    expect(corsHeaders("https://a.test")["Vary"]).toBe("Origin");
  });
  it("detects an oversized Content-Length", () => {
    expect(tooLarge(String(MAX_BYTES + 1))).toBe(true);
    expect(tooLarge(String(MAX_BYTES))).toBe(false);
    expect(tooLarge(null)).toBe(false);
    expect(tooLarge("abc")).toBe(false);
  });
});
