// Download menu for one layer: the three methods (THREDDS file, THREDDS NCSS subset, ERDDAP subset)
// for the selected date and extent, each with Download, Copy URL and Add to cart. A floating
// dialog next to the button on wide screens, a bottom sheet on phones.
import { html, css, nothing } from "lit";
import { CwElement } from "../base";
import type { IsoDate, LayerConfig, LayerInstance } from "../../core/types";
import { isIsoDate, latestDate } from "../../core/dates";
import { METHOD_LABELS, type DataMethod } from "../../services/dataAccess";
import { icon } from "../icons";
import "./cw-extent-setting";
import { addToCart, downloadSettings, linksFor, requestFor, triggerDownload } from "./dataAccessState";

const HELP: Record<DataMethod, string> = {
  fileserver: "The whole NetCDF file for the date, whatever the extent.",
  ncss: "Cut to the extent on the server; NetCDF.",
  erddap: "Cut to the extent (and date range) in ERDDAP; NetCDF.",
};

export class CwDataMenu extends CwElement {
  static override properties = {
    ...CwElement.properties,
    inst: { attribute: false },
    cfg: { attribute: false },
    trigger: { attribute: false },
    notice: { state: true },
    to: { state: true },
    hiddenWhileDrawing: { state: true },
  };
  declare inst: LayerInstance;
  declare cfg: LayerConfig;
  declare trigger: HTMLElement;
  declare notice: string;
  /** Optional ERDDAP range end typed in the menu ("" = a single date). Not part of the app state. */
  declare to: string;

  /** The range end to use: after the start date and never after the latest selectable date. */
  private rangeEnd(start: IsoDate): IsoDate | null {
    if (!isIsoDate(this.to)) return null;
    const end = this.to > latestDate() ? latestDate() : this.to;
    return end > start ? end : null;
  }

  private onTo = (e: Event) => {
    const el = e.target as HTMLInputElement;
    const start = requestFor(this.ctx, this.inst).date;
    const end = isIsoDate(el.value) ? (el.value > latestDate() ? latestDate() : el.value) : "";
    this.to = end && end > start ? end : "";
    el.value = this.to;
  };
  declare hiddenWhileDrawing: boolean;

  constructor() {
    super();
    this.notice = "";
    this.to = "";
    this.hiddenWhileDrawing = false;
  }

  private offSettings: (() => void) | null = null;

  override connectedCallback(): void {
    super.connectedCallback();
    // The URLs follow the extent setting, which the embedded setting component edits.
    this.offSettings = downloadSettings.subscribe(() => this.requestUpdate());
    document.addEventListener("keydown", this.onKey, true);
    document.addEventListener("pointerdown", this.onPointer, true);
    this.addEventListener("cw-draw-start", () => (this.hiddenWhileDrawing = true));
    this.addEventListener("cw-draw-end", () => {
      this.hiddenWhileDrawing = false;
      void this.updateComplete.then(() => this.focusFirst());
    });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.offSettings?.();
    document.removeEventListener("keydown", this.onKey, true);
    document.removeEventListener("pointerdown", this.onPointer, true);
  }

  /** Close and hand focus back to the button that opened the menu. */
  close(): void {
    const t = this.trigger;
    this.remove();
    if (t?.isConnected) t.focus();
  }

  focusFirst(): void {
    this.renderRoot.querySelector<HTMLElement>("input:checked, button")?.focus();
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || this.hiddenWhileDrawing) return;
    // The extent drawer owns Esc while drawing; otherwise Esc closes just this menu, not the drawer.
    e.stopPropagation();
    e.preventDefault();
    this.close();
  };

  private onPointer = (e: PointerEvent) => {
    if (this.hiddenWhileDrawing) return;
    const path = e.composedPath();
    if (path.includes(this) || path.includes(this.trigger)) return;
    this.remove(); // a click elsewhere: no focus steal
  };

  protected override updated(): void {
    this.place();
  }

  /** Wide screens: under the button, kept inside the window. Phones use the CSS bottom sheet. */
  private place() {
    const box = this.renderRoot.querySelector<HTMLElement>(".menu");
    if (!box || !this.trigger?.isConnected) return;
    const r = this.trigger.getBoundingClientRect();
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    const below = r.bottom + 4;
    const top = below + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 4) : below;
    this.style.setProperty("--x", `${left}px`);
    this.style.setProperty("--y", `${top}px`);
  }

  private copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      this.notice = "URL copied to the clipboard.";
    } catch {
      this.notice = "Could not copy. Select the URL below and copy it by hand.";
    }
  };

  override render() {
    const { cfg, inst } = this;
    const start = requestFor(this.ctx, inst).date;
    const end = inst.date ? null : this.rangeEnd(start);
    const req = requestFor(this.ctx, inst, end);
    const links = linksFor(this.ctx, inst, cfg, end);
    const range = req.dateEnd ? `${req.date} to ${req.dateEnd}` : req.date;
    return html`<div
      class="menu"
      role="dialog"
      aria-label=${`Download ${cfg.title}`}
      ?hidden=${this.hiddenWhileDrawing}
    >
      <header>
        <h3>Download</h3>
        <button
          class="icon-btn"
          aria-label="Close download menu"
          title="Close (Esc)"
          @click=${() => this.close()}
        >
          ${icon("close")}
        </button>
      </header>
      <p class="what">${cfg.title}<br /><span class="muted">${range}</span></p>
      <cw-extent-setting .ctx=${this.ctx}></cw-extent-setting>
      ${
        links.length
          ? html`<ul class="methods">
              ${links.map(
                (l) =>
                  html`<li>
                    <div class="m-title">${METHOD_LABELS[l.method]}</div>
                    <div class="muted m-help">${HELP[l.method]}</div>
                    ${
                      l.method === "erddap" && !inst.date
                        ? html`<label class="to"
                            >To (optional)
                            <input
                              type="date"
                              data-field="to"
                              .value=${this.to}
                              min=${start}
                              max=${latestDate()}
                              @change=${this.onTo}
                          /></label>`
                        : nothing
                    }
                    <code class="url" tabindex="0" aria-label=${`${METHOD_LABELS[l.method]} URL`}
                      >${l.url}</code
                    >
                    <div class="row">
                      <button
                        class="btn primary"
                        data-act="download"
                        aria-label=${`Download ${METHOD_LABELS[l.method]}`}
                        @click=${() => {
                          triggerDownload(l.url, l.filename);
                          this.notice = `Download started: ${l.filename}`;
                        }}
                      >
                        ${icon("download")} Download
                      </button>
                      <button
                        class="btn"
                        data-act="copy"
                        aria-label=${`Copy URL for ${METHOD_LABELS[l.method]}`}
                        @click=${() => this.copy(l.url)}
                      >
                        ${icon("copy")} Copy URL
                      </button>
                      <button
                        class="btn"
                        data-act="cart"
                        aria-label=${`Add to cart: ${METHOD_LABELS[l.method]}`}
                        @click=${() => (this.notice = addToCart(cfg, req, l))}
                      >
                        ${icon("cart")} Add to cart
                      </button>
                    </div>
                  </li>`,
              )}
            </ul>`
          : html`<p class="muted">No download is available for this product on this date.</p>`
      }
      <p class="notice muted" role="status">${this.notice || nothing}</p>
    </div>`;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      :host {
        position: fixed;
        inset: 0;
        z-index: 40;
        pointer-events: none;
      }
      [hidden] {
        display: none !important;
      }
      .menu {
        pointer-events: auto;
        position: fixed;
        inset-inline-start: var(--x, 8px);
        inset-block-start: var(--y, 8px);
        inline-size: min(380px, calc(100vw - 16px));
        max-block-size: calc(100vh - 16px);
        overflow: auto;
        overscroll-behavior: contain;
        background: light-dark(#ffffff, #111820);
        border: 1px solid var(--cw-border);
        border-radius: 12px;
        box-shadow: var(--cw-shadow);
        padding: 4px 12px 12px;
        display: grid;
        gap: 8px;
        font-size: 13px;
      }
      header {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      h3 {
        margin: 0;
        font-size: 15px;
      }
      .what {
        margin: 0;
      }
      .methods {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 8px;
      }
      .methods li {
        border: 1px solid var(--cw-border);
        border-radius: 10px;
        padding: 8px;
        background: var(--cw-surface-2);
        display: grid;
        gap: 4px;
      }
      .m-title {
        font-weight: 600;
      }
      .m-help {
        font-size: 12px;
      }
      .to {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
      }
      .url {
        display: block;
        font: 11px/1.3 var(--cw-mono);
        max-block-size: 3.9em;
        overflow: auto;
        overflow-wrap: anywhere;
        padding: 4px 6px;
        border-radius: 6px;
        background: var(--cw-bg);
        border: 1px solid var(--cw-border-soft);
      }
      .row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .btn {
        min-block-size: 36px;
      }
      .notice {
        margin: 0;
        min-block-size: 1.4em;
        font-size: 12px;
      }
      @media (max-width: 640px) {
        .menu {
          inset-inline: 0;
          inset-block: auto 0;
          inline-size: auto;
          max-block-size: 85vh;
          border-radius: 12px 12px 0 0;
        }
      }
    `,
  ];
}

customElements.define("cw-data-menu", CwDataMenu);
