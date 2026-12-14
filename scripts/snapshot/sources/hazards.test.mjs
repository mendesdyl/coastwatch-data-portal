import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { kmlToFeatures } from "../lib/parsers.mjs";
import { kmlsInKmz } from "./hazards.mjs";

describe("kmlsInKmz", () => {
  it("unzips every .kml of a KMZ, ignoring other entries", () => {
    const kml = `<kml><Placemark><name>Track</name><LineString><coordinates>-80,25 -79,26</coordinates></LineString></Placemark></kml>`;
    const kmz = Buffer.from(zipSync({ "doc.kml": strToU8(kml), "icon.png": new Uint8Array([1, 2, 3]) }));
    const kmls = kmlsInKmz(kmz);
    expect(kmls).toEqual([kml]);
    expect(kmlToFeatures(kmls[0], { storm: "al012026" })[0].properties).toEqual({
      name: "Track",
      storm: "al012026",
    });
  });
});
