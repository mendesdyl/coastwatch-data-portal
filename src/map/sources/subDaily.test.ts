// Regression guard for every sub-daily product in config: its code, step and the file or tile the
// time engine asks for at a given slot. Adding a sub-daily layer fails the inventory test until it is
// listed here and in the table in src/time/CLAUDE.md.
import { describe, expect, it } from "vitest";
import gridded from "../../../public/config/layers/gridded.json";
import imagery from "../../../public/config/layers/imagery.json";
import { isSubDaily, parseStep } from "../../core/steps";
import type { AppState, LayerConfig, LayerInstance, ThreddsWmsSource, XyzTimeSource } from "../../core/types";
import { datedPart } from "./threddsParams";
import { slotFor, tileUrl } from "./xyzTimeParams";

const all = [...gridded.layers, ...imagery.layers] as unknown as LayerConfig[];
const subDaily = all.filter((l) => {
  const t = "time" in l.source ? l.source.time : undefined;
  const s = t && parseStep(t.step);
  return s && isSubDaily(s);
});
const st = (date: string, time: string | null) => ({ date, time }) as unknown as AppState;
const inst = (id: string): LayerInstance => ({ uid: id, id, opacity: 1, visible: true });

/** id → [code, step] */
const INVENTORY: Record<string, [string, string]> = {
  "acsponppviirsl3-u": ["t", "PT10M"],
  "acspon20-viirsl3-u": ["t", "PT10M"],
  "acspomaavhrrl3-u": ["t", "PT10M"],
  "acspombavhrrl3-u": ["t", "PT10M"],
  "acspomcavhrrl3-u": ["t", "PT10M"],
  "acspoh08-ahil3-c": ["h", "PT1H"],
  "acspoh09-ahil3-c": ["h", "PT1H"],
  "acspog17-abil3-c": ["h", "PT1H"],
  "acspog18-abil3-c": ["h", "PT1H"],
  "acspog19-abil3-c": ["h", "PT1H"],
  "tc-goes18": ["t", "PT10M"],
  "tc-goes19": ["t", "PT10M"],
};

describe("sub-daily inventory", () => {
  it("lists exactly the sub-daily layers in config", () => {
    const found = Object.fromEntries(
      subDaily.map((l) => {
        const t = (l.source as { time: { code: string; step: string } }).time;
        return [l.id, [t.code, t.step]];
      }),
    );
    expect(found).toEqual(INVENTORY);
  });
  it("every sub-daily layer has a lag so a default slot can be computed", () => {
    for (const l of subDaily) {
      const t = (l.source as { time: { lagMinutes?: number } }).time;
      expect(t.lagMinutes, l.id).toBeGreaterThan(0);
    }
  });
  it("the LEO L3S composites (code t, fixed 12:00 file) are daily", () => {
    for (const l of all.filter((x) => /^acspo(nrt|ran)-/.test(x.id))) {
      expect((l.source as { time: { step: string } }).time.step, l.id).toBe("P1D");
    }
  });
});

describe("sub-daily THREDDS products ask for the slot's own file", () => {
  const thredds = subDaily.filter((l) => l.source.type === "thredds-wms");
  it.each(thredds.map((l) => [l.id] as const))("%s", (id) => {
    const l = thredds.find((x) => x.id === id)!;
    const src = l.source as ThreddsWmsSource;
    const file = (date: string, time: string | null) =>
      datedPart(src, undefined, st(date, time))!.path.split("/").pop()!;
    // 2026-12-14 is day 348; the directory carries YYYY/JJJ.
    expect(datedPart(src, undefined, st("2026-12-14", "12:00"))!.path).toMatch(/^2026\/348\//);
    if (src.time.code === "h") {
      expect(file("2026-12-14", "12:00")).toMatch(/^20261214120000-/);
      // Minutes are ignored by hourly files, and a time off the hour snaps down.
      expect(file("2026-12-14", "12:50")).toBe(file("2026-12-14", "12:00"));
      expect(file("2026-12-14", "13:00")).not.toBe(file("2026-12-14", "12:00"));
    } else {
      expect(file("2026-12-14", "12:10")).toMatch(/^20261214121000-/);
      expect(file("2026-12-14", "12:17")).toBe(file("2026-12-14", "12:10"));
      expect(file("2026-12-14", "23:50")).toMatch(/^20261214235000-/);
      expect(file("2026-12-14", null)).toMatch(/^20261214000000-/);
    }
  });
});

describe("GOES true colour tiles", () => {
  it.each(["tc-goes18", "tc-goes19"])("%s uses {YYYY}{DOY}{HH}{mm} of the snapped slot", (id) => {
    const l = all.find((x) => x.id === id)!;
    const src = l.source as XyzTimeSource;
    const slot = slotFor(src, inst(id), st("2026-12-14", "23:47"));
    expect(slot).toEqual({ date: "2026-12-14", time: "23:40" });
    expect(tileUrl(src, slot, [2, 1, 1])).toContain("/2026348" + "2340/");
  });
});
