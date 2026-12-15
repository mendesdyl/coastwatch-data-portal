import { describe, expect, it } from "vitest";
import { GLOBAL_EXTENT } from "./dataAccess";
import { createDownloadSettings, resolveExtent } from "./downloadSettings";

describe("download extent settings", () => {
  it("starts global; a box switches to box mode and clearing returns to global", () => {
    const st = createDownloadSettings();
    const seen: string[] = [];
    st.subscribe((s) => seen.push(s.mode));
    expect(st.get()).toEqual({ mode: "global", box: null });
    st.setBox([-60, 10, -70, 20]);
    expect(st.get()).toEqual({ mode: "box", box: [-70, 10, -60, 20] });
    st.setMode("view");
    expect(st.get().box).toEqual([-70, 10, -60, 20]); // kept while another mode is chosen
    st.setBox(null);
    expect(st.get()).toEqual({ mode: "global", box: null });
    expect(seen).toEqual(["box", "view", "global"]);
  });
  it("resolves the extent for each mode", () => {
    const view: [number, number, number, number] = [-80, 30, -60, 45];
    expect(resolveExtent({ mode: "global", box: null }, view)).toEqual(GLOBAL_EXTENT);
    expect(resolveExtent({ mode: "view", box: null }, view)).toEqual(view);
    expect(resolveExtent({ mode: "view", box: null }, null)).toEqual(GLOBAL_EXTENT);
    expect(resolveExtent({ mode: "box", box: [-70, 10, -60, 20] }, view)).toEqual([-70, 10, -60, 20]);
    expect(resolveExtent({ mode: "box", box: null }, view)).toEqual(view);
  });
});
