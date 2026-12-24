import { describe, expect, it } from "vitest";
import fixtures from "./fixtures/portal-urls.json";
import gridded from "../../public/config/layers/gridded.json";
import type { TimeTemplate } from "../core/types";
import {
  buildDatedPart,
  dateFromDoy,
  dayOfYear,
  daysInMonth,
  isLeap,
  millis,
  nasaWeekStart,
  parts,
  sMonth,
  weekStart,
} from "./engine";

type Layer = { id: string; legacyId: string; source: { base?: string; time?: TimeTemplate } };
const layers = gridded.layers as Layer[];
const byId = new Map(layers.map((l) => [l.id, l]));
const byLegacy = new Map(layers.map((l) => [l.legacyId, l]));
const url = (id: string, date: string, time: string | null = null) => {
  const l = byId.get(id)!;
  const d = buildDatedPart(l.source.time!, date, time);
  return d && { path: d.path, params: d.params };
};

describe("calendar helpers", () => {
  it("knows leap years and month lengths", () => {
    expect([1900, 2000, 2024, 2026].map(isLeap)).toEqual([false, true, true, false]);
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
  });
  it("computes day of year and its inverse", () => {
    expect(dayOfYear(2026, 1, 1)).toBe(1);
    expect(dayOfYear(2024, 12, 31)).toBe(366);
    expect(dayOfYear(2026, 12, 10)).toBe(344);
    expect(dateFromDoy(2024, 60)).toBe("2024-02-29");
    expect(parts("2026-03-05", "18:30")).toMatchObject({
      YYYY: "2026",
      MM: "03",
      DD: "05",
      JJJ: "064",
      hh: "18",
      mm: "30",
    });
  });
  it("bins weeks from day 1, so a bin's last day stays in it", () => {
    expect([1, 7, 8, 14, 15].map(weekStart)).toEqual([1, 1, 8, 8, 15]);
    expect([1, 8, 9, 344, 345].map(nasaWeekStart)).toEqual([1, 1, 9, 337, 345]);
  });
  it("names month spans with the real month length", () => {
    expect(sMonth(parts("2024-02-10"), "x_F")).toBe("2024032_2024060_F29");
    expect(sMonth(parts("2026-02-10"), "x_F")).toBe("2026032_2026059_F28");
    expect(sMonth(parts("2024-01-31"), "x_D")).toBe("2024001_2024031_D31");
  });
  it("gives ArcGIS epoch milliseconds in UTC", () => {
    expect(millis("2026-12-10")).toBe(Date.UTC(2026, 11, 10));
    expect(millis("2026-12-10", 18)).toBe(Date.UTC(2026, 11, 10, 18));
  });
});

// One fixture per time code. Each URL below was confirmed to load from the live THREDDS server
// on 2026-12-14 (scripts/check-time-live.mjs → reports/time-live.md), unless noted.
describe("one verified fixture per time code", () => {
  const cases: [
    code: string,
    id: string,
    date: string,
    time: string | null,
    path: string,
    params?: Record<string, string>,
  ][] = [
    [
      "d",
      "ghrsst-blended-ospo",
      "2026-12-13",
      null,
      "2026/20261213000000-OSPO-L4_GHRSST-SSTfnd-Geo_Polar_Blended_Night-GLOB-v02.0-fv01.0.nc",
    ],
    [
      "t",
      "acsponrt-dyl3-s",
      "2026-12-13",
      "12:00",
      "2026/347/20261213120000-STAR-L3S_GHRSST-SSTsubskin-LEO_Daily-ACSPO_V2.81-v02.0-fv01.0.nc",
    ],
    [
      "p",
      "acsponppviirscw",
      "2025-06-01",
      null,
      "VSSTNCW_B2025152_B2025152_D1_WW00_mixed_seasurfacetemperature.nc",
    ],
    ["m", "chl-viirs-m", "2026-10-14", null, "V2026274_2026304_F31_WW00_chlora.nc"],
    ["w", "chl-viirs-w", "2026-11-02", null, "V2026302_2026308_F7_WW00_chlora.nc"],
    [
      "h",
      "acspoh09-ahil3-c",
      "2026-12-13",
      "12:00",
      "2026/347/20261213120000-STAR-L3C_GHRSST-SSTsubskin-AHI_H09-ACSPO_V2.90-v02.0-fv01.0.nc",
    ],
    ["c", "sla", "2026-12-13", null, "2026/rads_global_nrt_sla_20261213_20261214_001.nc"],
    ["b", "mesi", "2026-11-03", null, "MESI_v1_multi_global_daily_s20261103_e20261103.nc"],
    ["x", "chl-n20-viirs-x", "2026-11-30", null, "2026/VR1VCW_C2026334_C2026340_F7_WW00_edgemask_chlora.nc"],
    ["N", "seascapes8", "2026-07-03", null, "SEASCAPES.nc", { TIME: "2026-06-26T12:00:00Z" }],
    ["S", "seascapes-m", "2026-06-14", null, "SEASCAPES.nc", { TIME: "2026-06-15T12:00:00Z" }],
    ["T", "tchp", "2026-09-09", null, "TCHP.nc", { TIME: "2026-09-09T12:00:00Z" }],
    ["e", "nrcs-sar", "2026-12-13", null, "2026/SAR_composite_2026347T0000_2026347T2359_NP06_1km_nrcs.nc"],
    ["g", "nceiblendmthwind", "2026-10-14", null, "2026/NBSv02_wind_monthly_202610.nc"],
    ["o", "murssteez-o", "2022-08-20", null, "JPLMUR_2022213_MONTHLY_L4ANALYSIS_SST_EC_1KM.nc"],
    ["v", "murssteez-v", "2021-06-15", null, "JPLMUR_2021001_ANNUAL_L4ANALYSIS_SST_EC_1KM.nc"],
  ];
  it.each(cases)("%s: %s on %s", (code, id, date, time, path, params = {}) => {
    expect(byId.get(id)!.source.time!.code).toBe(code);
    expect(url(id, date, time)).toEqual({ path, params });
  });
  it("f (high-res sectors) and z (ArcGIS time param) have no dated file", () => {
    expect(url("chl750-viirsv", "2026-12-13")).toBeNull();
    expect(url("xsnpp-viirs", "2026-12-13")).toBeNull();
  });
  it("fixes the portal's bugs the live server confirmed", () => {
    // x: portal concatenated "060" + 6 → "0606" (404); the real file ends on day 066.
    expect(url("chl-n20-viirs-x", "2026-03-01")?.path).toBe(
      "2026/VR1VCW_C2026060_C2026066_F7_WW00_edgemask_chlora.nc",
    );
    // m, leap-year January: portal started at day 000 (404).
    expect(url("chl-viirs-m", "2024-01-15")?.path).toBe("V2024001_2024031_F31_WW00_chlora.nc");
    // m, leap-year February: the file says F29 (portal wrote F28, 404).
    expect(url("chl-viirs-m", "2024-02-10")?.path).toBe("V2024032_2024060_F29_WW00_chlora.nc");
    // m, common-year February starts on day 032 (portal: 031, 404).
    expect(url("chl-viirs-m", "2026-02-28")?.path).toBe("V2026032_2026059_F28_WW00_chlora.nc");
  });
  it("covers every time code used by the catalog", () => {
    const codes = new Set(layers.map((l) => l.source.time?.code).filter(Boolean));
    expect([...codes].sort()).toEqual([
      "N",
      "S",
      "T",
      "b",
      "c",
      "d",
      "e",
      "f",
      "g",
      "h",
      "m",
      "o",
      "p",
      "t",
      "v",
      "w",
      "x",
      "z",
    ]);
  });
});

/**
 * Where (and why) the original createFilename() is wrong. Each was checked against the live server
 * or follows from the calendar; see src/time/CLAUDE.md.
 */
function knownPortalBug(code: string, date: string): string | null {
  const p = parts(date);
  if (code === "w") return "w: the original throws (reads fileName before assigning it)";
  if (code === "x" && p.doy < 100) return "x: JJJ+6 string concatenation for days < 100";
  if (["m", "o", "S"].includes(code) && p.day === 1)
    return "1st of month: UTC date read in US local time → previous month";
  if (code === "N" && p.month === 1 && p.day === 1)
    return "Jan 1: UTC date read in US local time → previous year";
  if (code === "m" && isLeap(p.year) && p.month <= 2) return "leap-year Jan start day 000 / Feb suffix F28";
  if (code === "m" && !isLeap(p.year) && p.month === 2)
    return "common-year Feb: leap offset applied to Feb (starts day 031)";
  if (code === "N" && p.doy % 8 === 0) return "N: floor(doy/8) picks the next 8-day bin on a bin's last day";
  return null;
}

const renamedByCoOps = (path: string) =>
  path
    .replace(/nos\.wcofs\.avg\.(\w+)\.(\d{8})\.t03z/, "wcofs.t03z.$2.avg.$1")
    .replace(/nos\.cbofs\.vibrioprob\.(\d{8})\.t00z/, "cbofs.t00z.$1.vibrioprob");

describe("matches the original portal everywhere else", () => {
  type Case = [legacyId: string, date: string, want: string | null | { error: string }];
  const cases = fixtures.cases as Case[];
  it(`agrees on all ${cases.length} recorded cases except documented portal bugs`, () => {
    const explained: Record<string, number> = {};
    const unexplained: string[] = [];
    for (const [legacyId, date, want] of cases) {
      const layer = byLegacy.get(legacyId);
      const t = layer?.source.time;
      const got = t ? buildDatedPart(t, date, `${fixtures.hour}:${fixtures.minute}`) : null;
      const ours = got === null ? null : `${got.path}?${got.params.TIME ? `&TIME=${got.params.TIME}` : ""}`;
      const theirs = typeof want === "string" ? want.replace(/&$/, "") : want;
      if (JSON.stringify(ours) === JSON.stringify(theirs)) continue;
      // Layers whose time block was removed in config overrides (static reference layers).
      if (!t && legacyId === "xnoaaEEZz") continue;
      // Config correction, not an engine difference: the nLw 410 weekly/monthly files on the server
      // have no `_edgemask` (verified live 2026-12-24; scripts/config-overrides.json).
      if (/^nlw410VIIRS[wm]$/.test(legacyId) && theirs?.toString().replace("_edgemask", "") === ours)
        continue;
      // Config correction: NOAA CO-OPS renamed its model files (verified live 2026-12-24; same folder and days).
      if (typeof theirs === "string" && renamedByCoOps(theirs) === ours) continue;
      const why = t ? knownPortalBug(t.code, date) : null;
      if (why) explained[why] = (explained[why] ?? 0) + 1;
      else unexplained.push(`${legacyId} ${date}: ours ${ours} vs portal ${JSON.stringify(theirs)}`);
    }
    expect(unexplained).toEqual([]);
    // Every documented bug must actually occur in the fixtures (no stale excuses).
    expect(Object.keys(explained).sort()).toHaveLength(7);
  });
});

describe("one file with every date (code T)", () => {
  const t = { code: "T", fileBase: "SST.nc" };
  it("asks for noon of a daily grid, whatever the time of day", () => {
    expect(buildDatedPart({ ...t, step: "P1D" }, "2026-12-24", "16:00")).toEqual({
      path: "SST.nc",
      params: { TIME: "2026-12-24T12:00:00Z" },
    });
  });
  it("asks for the slot of an hourly one", () => {
    expect(buildDatedPart({ ...t, step: "PT1H" }, "2026-12-24", "16:00")?.params).toEqual({
      TIME: "2026-12-24T16:00:00Z",
    });
  });
});
