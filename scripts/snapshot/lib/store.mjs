// Reads and writes public/snapshots/. A file is only rewritten when its content changed (ignoring the
// `generated` stamp), so an unchanged run leaves the working tree clean and the Action commits nothing.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export function createStore(dir) {
  const abs = (file) => path.join(dir, file);
  const same = (a, b) => JSON.stringify({ ...a, generated: 0 }) === JSON.stringify({ ...b, generated: 0 });
  async function readJson(file) {
    try {
      return JSON.parse(await readFile(abs(file), "utf8"));
    } catch {
      return null;
    }
  }
  async function put(file, data) {
    await mkdir(path.dirname(abs(file)), { recursive: true });
    await writeFile(abs(file), data);
  }
  return {
    dir,
    readJson,
    /** Writes `{generated, ...body}` unless only `generated` differs; `compact` drops indentation for big files. Returns the file's `generated` stamp and whether it was written. */
    async writeJson(file, body, now, { compact = false } = {}) {
      const next = { generated: now, ...body };
      const prev = await readJson(file);
      if (prev && typeof prev.generated === "string" && same(prev, next)) {
        return { generated: prev.generated, written: false };
      }
      await put(file, JSON.stringify(next, null, compact ? 0 : 1) + "\n");
      return { generated: now, written: true };
    },
    /** Binary mirror (KMZ). */
    async writeBinary(file, buf) {
      let prev = null;
      try {
        prev = await readFile(abs(file));
      } catch {
        /* first write */
      }
      if (prev && prev.equals(buf)) return { written: false };
      await put(file, buf);
      return { written: true };
    },
    async has(file) {
      try {
        await readFile(abs(file));
        return true;
      } catch {
        return false;
      }
    },
  };
}
