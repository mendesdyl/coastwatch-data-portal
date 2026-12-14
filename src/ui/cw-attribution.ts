// "Source: …" line along the bottom of the map: the basemap's credit, then each visible layer's credit
// in draw order. One truncated line; click or tap expands it (the full text is also the tooltip).
import { html, css } from "lit";
import { CwElement } from "./base";
import { formatSource, sourceCredits } from "../core/credits";
import type { AppState } from "../core/types";

export class CwAttribution extends CwElement {
  static override properties = { ...CwElement.properties, expanded: { state: true } };
  declare expanded: boolean;

  constructor() {
    super();
    this.expanded = false;
  }

  protected override watches(next: AppState, prev: AppState): boolean {
    return next.basemap !== prev.basemap || next.layers !== prev.layers;
  }

  override render() {
    const text = formatSource(sourceCredits(this.ctx.config, this.state));
    if (!text) return html``;
    return html`<button
      class=${this.expanded ? "line open" : "line"}
      aria-expanded=${this.expanded}
      title=${text}
      @click=${() => (this.expanded = !this.expanded)}
    >
      ${text}
    </button>`;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      :host {
        display: block;
      }
      .line {
        display: block;
        inline-size: 100%;
        box-sizing: border-box;
        padding: 0 8px;
        font-size: 11px;
        line-height: calc(var(--cw-attr-h) - 1px);
        text-align: start;
        color: var(--cw-fg-muted);
        background: var(--cw-surface);
        border-block-start: 1px solid var(--cw-border);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .line.open {
        white-space: normal;
        line-height: 1.4;
        padding-block: 3px;
      }
      .line:hover {
        color: var(--cw-fg);
      }
      .line:focus-visible {
        outline-offset: -2px;
      }
    `,
  ];
}

customElements.define("cw-attribution", CwAttribution);
