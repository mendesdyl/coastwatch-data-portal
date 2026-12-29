import { describe, expect, it } from "vitest";
import type { AppConfig } from "../core/types";
import { jsonpDocument, readErddap, replyOf } from "./erddapJsonp";

const table = {
  columnNames: ["time", "analysed_sst"],
  columnTypes: ["String", "float"],
  columnUnits: ["UTC", "kelvin"],
  rows: [["2026-12-26T12:00:00Z", 296.12]],
};
const app = { hosts: { "erddap.test": { cors: false, jsonp: true } } } as unknown as AppConfig;

describe("jsonpDocument", () => {
  const doc = jsonpDocument('https://erddap.test/erddap/griddap/x.json?v%5B(1)%5D&a="<b>', "id</script>");
  it("lets only inline code and the one host run, and sends no referrer", () => {
    expect(doc).toContain("default-src 'none'; script-src 'unsafe-inline' https://erddap.test\"");
    expect(doc).toContain('<meta name="referrer" content="no-referrer">');
  });
  it("escapes the URL for its attribute and adds the callback", () => {
    expect(doc).toContain(
      'src="https://erddap.test/erddap/griddap/x.json?v%5B(1)%5D&amp;a=&quot;&lt;b&gt;&amp;.jsonp=cwjsonp"',
    );
  });
  it("cannot be broken out of by the id", () => {
    expect(doc).toContain('"id\\u003c/script>"');
    expect(doc.match(/<\/script>/g)).toHaveLength(2);
  });
});

describe("replyOf", () => {
  it("takes a well formed table of the right id", () => {
    expect(replyOf({ id: "a", table }, "a")).toEqual({
      table: { columnNames: table.columnNames, columnUnits: table.columnUnits, rows: table.rows },
    });
  });
  it("ignores other ids and other messages", () => {
    for (const data of [null, "x", { id: "b", table }, { table }]) expect(replyOf(data, "a")).toBeNull();
  });
  it("reports the frame's error and any other shape as an error", () => {
    const bad = [
      { id: "a", error: true },
      { id: "a" },
      { id: "a", table: { columnNames: "x", rows: [] } },
      { id: "a", table: { columnNames: [1], rows: [] } },
      { id: "a", table: { columnNames: ["v"], rows: [[{ html: "<img>" }]] } },
      { id: "a", table: { columnNames: ["v"], rows: [[1, 2]] } },
      { id: "a", table: { columnNames: ["v"], columnUnits: [3], rows: [[1]] } },
    ];
    for (const data of bad) expect(replyOf(data, "a")).toHaveProperty("error");
  });
  it("fills missing units", () => {
    expect(replyOf({ id: "a", table: { columnNames: ["v"], rows: [[null]] } }, "a")).toEqual({
      table: { columnNames: ["v"], columnUnits: [null], rows: [[null]] },
    });
  });
});

describe("readErddap", () => {
  const signal = new AbortController().signal;
  it("refuses hosts without the flag and anything but https", async () => {
    await expect(readErddap(app, "https://other.test/x.json?a", signal)).rejects.toThrow("host");
    await expect(readErddap(app, "http://erddap.test/x.json?a", signal)).rejects.toThrow("host");
  });
});
