// Cursor latitude/longitude readout (scale lines are OL controls styled in theme.css).
import { html, css } from "lit";
import { CwElement } from "./base";
import { formatLonLat } from "../core/format";

export class CwReadout extends CwElement {
  static override properties = { ...CwElement.properties, pos: { state: true } };
  declare pos: [number, number] | null;
  private off: (() => void) | null = null;

  constructor() {
    super();
    this.pos = null;
  }

  protected override watches(): boolean {
    return false;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.off = this.ctx.map.onCursor((p) => (this.pos = p));
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.off?.();
  }

  override render() {
    return html`<div class="readout" aria-hidden="true">
      ${this.pos ? formatLonLat(this.pos[0], this.pos[1], 3) : "—"}
    </div>`;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      .readout {
        font: 12px/1.4 var(--cw-mono);
        padding: 4px 8px;
        background: var(--cw-surface);
        border: 1px solid var(--cw-border);
        border-radius: 8px;
        min-inline-size: 22ch;
        text-align: center;
        font-variant-numeric: tabular-nums;
      }
    `,
  ];
}

customElements.define("cw-readout", CwReadout);
