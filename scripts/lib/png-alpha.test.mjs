import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { pngStats } from "./png-alpha.mjs";

function chunk(type, data) {
  const t = Buffer.from(type, "latin1");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])) >>> 0);
  return Buffer.concat([len, t, data, crc]);
}
function png(width, height, color, depth, rows, extra = []) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = depth;
  ihdr[9] = color;
  const raw = Buffer.concat(rows.map((r) => Buffer.concat([Buffer.from([0]), Buffer.from(r)])));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    ...extra,
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("pngStats", () => {
  it("counts visible RGBA pixels", () => {
    const empty = png(2, 2, 6, 8, [
      [0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0],
    ]);
    expect(pngStats(empty)).toMatchObject({ ok: true, visible: 0, total: 4 });
    const some = png(2, 1, 6, 8, [[255, 0, 0, 255, 0, 0, 0, 0]]);
    expect(pngStats(some).visible).toBe(1);
  });
  it("handles indexed PNGs with tRNS (1-bit)", () => {
    const plte = chunk("PLTE", Buffer.from([0, 0, 0, 255, 0, 0]));
    const trns = chunk("tRNS", Buffer.from([0, 255]));
    // 8 pixels, bits 10000000: one pixel uses opaque index 1
    expect(pngStats(png(8, 1, 3, 1, [[0b10000000]], [plte, trns])).visible).toBe(1);
    expect(pngStats(png(8, 1, 3, 1, [[0]], [plte, trns])).visible).toBe(0);
  });
  it("undoes Sub filters", () => {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(2, 0);
    ihdr.writeUInt32BE(1, 4);
    ihdr[8] = 8;
    ihdr[9] = 4; // grey + alpha
    const raw = Buffer.from([1, 10, 0, 0, 255]); // filter 1: second pixel = prior + delta
    const buf = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]);
    expect(pngStats(buf).visible).toBe(1);
  });
  it("rejects non-PNG data", () => {
    expect(pngStats(Buffer.from("<html>not found</html>".repeat(5))).ok).toBe(false);
  });
});

describe("pngStats on a real ncWMS tile", () => {
  it("sees coloured data in the fixture", () => {
    const r = pngStats(readFileSync(new URL("../../e2e/fixtures/sst-tile.png", import.meta.url)));
    expect(r.ok).toBe(true);
    expect(r.visible).toBeGreaterThan(0);
  });
});
