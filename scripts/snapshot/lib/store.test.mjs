import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createStore } from "./store.mjs";

const dir = await mkdtemp(path.join(tmpdir(), "snap-"));
afterAll(() => rm(dir, { recursive: true, force: true }));

describe("store", () => {
  const store = createStore(dir);
  it("writes a new file with its generated stamp", async () => {
    const r = await store.writeJson("a/b.json", { x: 1 }, "2026-01-01T00:00:00Z");
    expect(r).toEqual({ generated: "2026-01-01T00:00:00Z", written: true });
    expect(JSON.parse(await readFile(path.join(dir, "a/b.json"), "utf8"))).toEqual({
      generated: "2026-01-01T00:00:00Z",
      x: 1,
    });
  });
  it("leaves the file alone when only the stamp would change", async () => {
    const r = await store.writeJson("a/b.json", { x: 1 }, "2026-02-02T00:00:00Z");
    expect(r).toEqual({ generated: "2026-01-01T00:00:00Z", written: false });
  });
  it("rewrites with a new stamp when the content changed", async () => {
    const r = await store.writeJson("a/b.json", { x: 2 }, "2026-02-02T00:00:00Z");
    expect(r.written).toBe(true);
    expect((await store.readJson("a/b.json")).generated).toBe("2026-02-02T00:00:00Z");
  });
  it("only rewrites binary files that differ", async () => {
    expect((await store.writeBinary("k.kmz", Buffer.from("PK1"))).written).toBe(true);
    expect((await store.writeBinary("k.kmz", Buffer.from("PK1"))).written).toBe(false);
    expect((await store.writeBinary("k.kmz", Buffer.from("PK2"))).written).toBe(true);
  });
  it("reads a missing JSON file as null", async () => {
    expect(await store.readJson("nope.json")).toBeNull();
  });
});
