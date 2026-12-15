// "Source: …" line along the bottom of the map: the basemap's credit, then each visible layer's credit
// in draw order. One truncated line; click or tap expands it (the full text is also the tooltip).
import { html, css } from "lit";
import { CwElement } from "./base";
import { formatSource, sourceCredits } from "../core/credits";
import type { AppState } from "../core/types";
import { userDataTools } from "../map/userData";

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

  private offUser: (() => void) | null = null;
  protected override updated(): void {
    if (this.ctx && !this.offUser)
      this.offUser = userDataTools(this.ctx.map)?.data.store.subscribe(() => this.requestUpdate()) ?? null;
  }
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.offUser?.();
    this.offUser = null;
  }

  override render() {
    const credits = sourceCredits(this.ctx.config, this.state);
    // The user's own data is credited by its title (the file name) so a screenshot says where it came from.
    const mine = (userDataTools(this.ctx.map)?.data.store.get().layers ?? []).filter((l) => l.visible);
    if (mine.length) credits.push(`My data: ${mine.map((l) => l.title).join(", ")}`);
    const text = formatSource(credits);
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
      /* Bottom-right, only as wide as the text, capped at the space available (cw-app places the host). */
      :host {
        display: block;
        max-inline-size: 100%;
      }
      .line {
        display: block;
        box-sizing: border-box;
        inline-size: max-content;
        max-inline-size: 100%;
        margin-inline-start: auto;
        padding: 0 8px;
        font-size: 11px;
        line-height: calc(var(--cw-attr-h) - 1px);
        text-align: end;
        color: var(--cw-fg);
        background: var(--cw-glass);
        -webkit-backdrop-filter: blur(6px);
        backdrop-filter: blur(6px);
        border-block-start: 1px solid var(--cw-border);
        border-inline-start: 1px solid var(--cw-border);
        border-start-start-radius: 8px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      /* Tap or click shows all of it, wrapped, growing upward from the corner. */
      .line.open {
        white-space: normal;
        line-height: 1.4;
        padding-block: 3px;
        min-block-size: var(--cw-attr-h);
        max-inline-size: min(100%, 44em);
      }
      .line:focus-visible {
        outline-offset: -2px;
      }
    `,
  ];
}

customElements.define("cw-attribution", CwAttribution);
