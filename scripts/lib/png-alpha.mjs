// Tiny PNG inspector for the smoke checks: decodes the IDAT stream (zlib + scanline filters) just far
// enough to count non-transparent pixels. Supports non-interlaced PNGs of every colour type and bit
// depth that ncWMS emits (indexed + tRNS, RGBA, grey+alpha); anything else reports `unknown`.
import { Buffer } from "node:buffer";
import { inflateSync } from "node:zlib";

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * @param {Buffer} buf
 * @returns {{ok: boolean, width: number, height: number, visible: number, total: number, unknown?: boolean, error?: string}}
 */
export function pngStats(buf) {
  const fail = (error) => ({ ok: false, width: 0, height: 0, visible: 0, total: 0, error });
  if (buf.length < 33 || !buf.subarray(0, 8).equals(SIG)) return fail("not a PNG");
  let pos = 8;
  let ihdr = null;
  let plte = null;
  let trns = null;
  const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("latin1", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR")
      ihdr = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        depth: data[8],
        color: data[9],
        interlace: data[12],
      };
    else if (type === "PLTE") plte = data;
    else if (type === "tRNS") trns = data;
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (!ihdr || !idat.length) return fail("missing IHDR/IDAT");
  const { width, height, depth, color, interlace } = ihdr;
  const total = width * height;
  if (interlace) return { ok: true, width, height, visible: total, total, unknown: true };
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color];
  if (!channels) return fail(`colour type ${color}`);
  const bitsPerPixel = channels * depth;
  const bpp = Math.max(1, bitsPerPixel >> 3);
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  let raw;
  try {
    raw = inflateSync(Buffer.concat(idat));
  } catch (e) {
    return fail(`inflate: ${e.message}`);
  }
  if (raw.length < (stride + 1) * height) return fail("short image data");
  // Undo the scanline filters.
  const img = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? img[dst + x - bpp] : 0;
      const b = y > 0 ? img[dst - stride + x] : 0;
      const c = x >= bpp && y > 0 ? img[dst - stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      img[dst + x] = v & 0xff;
    }
  }
  let visible = 0;
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    for (let x = 0; x < width; x++) {
      let alpha = 255;
      if (color === 6) alpha = depth === 8 ? img[row + x * 4 + 3] : img[row + x * 8 + 6];
      else if (color === 4) alpha = depth === 8 ? img[row + x * 2 + 1] : img[row + x * 4 + 2];
      else if (color === 3) {
        const bit = x * depth;
        const idx = (img[row + (bit >> 3)] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
        alpha = trns && idx < trns.length ? trns[idx] : plte && idx * 3 < plte.length ? 255 : 0;
      }
      if (alpha > 0) visible++;
    }
  }
  return { ok: true, width, height, visible, total };
}
