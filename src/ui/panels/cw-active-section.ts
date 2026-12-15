// "On the map" section at the bottom of the Layers panel: the active layer instances in draw order,
// with reorder, visibility, opacity, palette bar and tools (M13). Stub until that work lands.
import { nothing } from "lit";
import { CwElement } from "../base";
import type { AppState } from "../../core/types";

export class CwActiveSection extends CwElement {
  protected override watches(n: AppState, p: AppState): boolean {
    return n.layers !== p.layers || n.selected !== p.selected;
  }

  override render() {
    return nothing;
  }
}

customElements.define("cw-active-section", CwActiveSection);
