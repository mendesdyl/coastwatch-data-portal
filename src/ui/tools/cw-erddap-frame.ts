// ERDDAP's one-row value table (`.xhtml`: only the table, no banner or footer) in a small sandboxed <iframe>.
// A cross-origin frame swallows clicks, so a transparent link laid over it opens the full ERDDAP page
// (`href`, the `.htmlTable` URL) in a new tab. The overlay is a pointer convenience (aria-hidden, not in the
// tab order); the row's own "Open value in ERDDAP" link is the keyboard and screen-reader path. The frame is
// display only: the page cannot read numbers out of it. Size and the "slow" delay come from app.json
// `ui.pointFrame`. The frame's load event fires for error pages too, so it only clears "Loading".
import { css, html, nothing } from "lit";
import { CwElement } from "../base";
import { resolvePointFrame } from "../../core/ui";

export class CwErddapFrame extends CwElement {
  static override properties = {
    ...CwElement.properties,
    src: {},
    href: {},
    label: {},
    loaded: { state: true },
    slow: { state: true },
  };
  /** The `.xhtml` URL shown in the frame. */
  declare src: string;
  /** The `.htmlTable` URL the overlay opens. */
  declare href: string;
  /** Layer and date, for the frame's title. */
  declare label: string;
  declare loaded: boolean;
  declare slow: boolean;

  constructor() {
    super();
    this.src = "";
    this.href = "";
    this.label = "";
    this.loaded = false;
    this.slow = false;
  }

  protected override watches(): boolean {
    return false;
  }

  private timer: ReturnType<typeof setTimeout> | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    this.loaded = false;
    this.slow = false;
    if (this.ctx) this.startTimer();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    super.willUpdate(changed);
    if (changed.has("ctx") && this.isConnected && !this.timer) this.startTimer();
  }

  private startTimer(): void {
    if (this.timer || !this.ctx) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.loaded) this.slow = true;
    }, resolvePointFrame(this.ctx.config.app).slowAfterMs);
  }

  private onLoad = () => {
    this.loaded = true;
    this.slow = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  };

  override render() {
    const spec = resolvePointFrame(this.ctx.config.app);
    return html`<div class="box" style=${`block-size:${spec.height}px`}>
        <iframe
          title=${`ERDDAP value table: ${this.label}`}
          src=${this.src}
          sandbox=""
          referrerpolicy="no-referrer"
          tabindex="-1"
          @load=${this.onLoad}
        ></iframe>
        <a
          class="overlay"
          data-role="frame-open"
          href=${this.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-hidden="true"
          tabindex="-1"
        ></a>
      </div>
      ${
        this.slow
          ? html`<p class="note muted" role="status">
              NOAA's ERDDAP is slow to answer; open it in a new tab.
            </p>`
          : this.loaded
            ? nothing
            : html`<p class="note muted" role="status">Loading ERDDAP's table…</p>`
      }`;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      :host {
        display: block;
      }
      .box {
        position: relative;
        inline-size: 100%;
        background: #ffffff;
        border: 1px solid var(--cw-border);
        border-radius: 8px;
        overflow: hidden;
      }
      iframe {
        position: absolute;
        inset: 0;
        inline-size: 100%;
        block-size: 100%;
        border: 0;
        background: #ffffff;
      }
      .overlay {
        position: absolute;
        inset: 0;
        cursor: pointer;
        border-radius: 8px;
      }
      .overlay:hover,
      .overlay:focus-visible {
        outline: 2px solid var(--cw-accent);
        outline-offset: -2px;
      }
      .note {
        margin: 2px 0 0;
        font-size: 12px;
      }
    `,
  ];
}

customElements.define("cw-erddap-frame", CwErddapFrame);
