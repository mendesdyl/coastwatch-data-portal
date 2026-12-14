import { describe, expect, it } from "vitest";
import imagery from "../../../public/config/layers/imagery.json";
import type { AppState, LayerConfig, LayerInstance, XyzTimeSource } from "../../core/types";
import { rowsAt, slotFor, tileUrl } from "./xyzTimeParams";

const cfgs = imagery.layers as unknown as LayerConfig[];
const src = (id: string) => cfgs.find((l) => l.id === id)!.source as XyzTimeSource;
const inst = (id: string, date?: string): LayerInstance => ({
  uid: `u-${id}`,
  id,
  opacity: 1,
  visible: true,
  ...(date ? { date } : {}),
});
const st = (date: string, time: string | null = null) => ({ date, time }) as unknown as AppState;

describe("xyz-time slots", () => {
  it("daily sources ignore the time of day", () => {
    expect(slotFor(src("tc-n20"), inst("tc-n20"), st("2026-12-10", "13:00"))).toEqual({
      date: "2026-12-10",
      time: null,
    });
  });
  it("sub-daily sources snap to the 10-minute step and default to 00:00", () => {
    expect(slotFor(src("tc-goes19"), inst("tc-goes19"), st("2026-12-10", "13:47"))).toEqual({
      date: "2026-12-10",
      time: "13:40",
    });
    expect(slotFor(src("tc-goes19"), inst("tc-goes19"), st("2026-12-10"))).toEqual({
      date: "2026-12-10",
      time: "00:00",
    });
  });
  it("a date-pinned instance keeps its own date", () => {
    expect(slotFor(src("tc-n20"), inst("tc-n20", "2026-01-02"), st("2026-12-10")).date).toBe("2026-01-02");
  });
});

describe("xyz-time tile URLs", () => {
  const ocview = "https://www.star.nesdis.noaa.gov/socd/mecb/color/ocview";
  it("OCView: year dir, compact date, level, row_col from the top", () => {
    expect(tileUrl(src("tc-n20"), { date: "2026-12-10", time: null }, [3, 5, 2])).toBe(
      `${ocview}/VIIRSJ1/truecolor/2026/20261210/3/2_5.png`,
    );
    expect(tileUrl(src("fc-snpp-veggie"), { date: "2026-01-02", time: null }, [0, 1, 0])).toBe(
      `${ocview}/VIIRS/falsecolor_veggie/2026/20260102/0/0_1.png`,
    );
  });
  it("land mask has no date", () => {
    const a = tileUrl(src("landmask"), { date: "2026-12-10", time: null }, [2, 3, 1]);
    const b = tileUrl(src("landmask"), { date: "2020-01-01", time: null }, [2, 3, 1]);
    expect(a).toBe(`${ocview}/landmask/LonLat/v4/2/1_3.png`);
    expect(b).toBe(a);
  });
  it("GOES: day of year + HHmm, disk level is zoom + 1, TMS row from the bottom", () => {
    // 2026-12-14 is day 348; zoom 3 has 8 rows, so row 2 from the top is row 5 from the bottom.
    expect(tileUrl(src("tc-goes18"), { date: "2026-12-14", time: "20:10" }, [3, 2, 2])).toBe(
      "https://oceanwatch.aoml.noaa.gov/GOES18_TRUECOLOR/20263482010/4/2/5.png",
    );
    expect(tileUrl(src("tc-goes19"), { date: "2026-01-05", time: "03:00" }, [0, 1, 0])).toBe(
      "https://oceanwatch.aoml.noaa.gov/GOES19_TRUECOLOR/20260050300/1/1/0.png",
    );
  });
  it("rows double per level from a one-tile-tall root", () => {
    expect([0, 1, 4, 7].map((z) => rowsAt(src("tc-n20"), z))).toEqual([1, 2, 16, 128]);
    expect(rowsAt(src("landmask"), 3)).toBe(8);
  });
});
