// The Level-1/2 search results, in a movable <cw-float-window> (id "l2results"; size from app.json).
//   - frame: no relay. NOAA's own results page (cwn_L2.cgi) in an <iframe>. The CGI is not readable
//     cross-origin, but it can be framed. The frame is sandboxed without scripts or same-origin, so the
//     page's own script links do nothing and it cannot reach this app; links open in new tabs.
//   - list: with the relay. The parsed granules (thumbnails, paging, FTP/wget lists).
// <cw-l2-panel> owns the search and pushes its state in; one window is reused by every search.
import { css, html, nothing } from "lit";
import { CwElement } from "../base";
import { resolveWindow } from "../../core/ui";
import { netcdfList, pageCount, pageSlice, wgetList, type L2Result } from "../../services/l2search";
import "../cw-float-window";
import type { CwFloatWindow } from "../cw-float-window";
import { icon } from "../icons";

export type ResultsMode = "frame" | "list";

export class CwL2Results extends CwElement {
  static override properties = {
    ...CwElement.properties,
    trigger: { attribute: false },
    mode: { attribute: false },
    url: { attribute: false },
    message: { attribute: false },
    results: { attribute: false },
    footprintId: { attribute: false },
    pageSize: { attribute: false },
    onFootprint: { attribute: false },
    onSave: { attribute: false },
    onCopy: { attribute: false },
    page: { state: true },
    frameLoading: { state: true },
  };
  declare trigger: HTMLElement | null;
  declare mode: ResultsMode;
  declare url: string;
  /** A status line from the search ("Searching…", "15 granules found.", an error). */
  declare message: string;
  declare results: L2Result[];
  declare footprintId: string | null;
  declare pageSize: number;
  declare onFootprint: (r: L2Result) => void;
  declare onSave: (text: string, name: string, type: string) => void;
  declare onCopy: () => void;
  declare page: number;
  declare frameLoading: boolean;

  constructor() {
    super();
    this.trigger = null;
    this.mode = "frame";
    this.url = "";
    this.message = "";
    this.results = [];
    this.footprintId = null;
    this.pageSize = 12;
    this.onFootprint = () => {};
    this.onSave = () => {};
    this.onCopy = () => {};
    this.page = 0;
    this.frameLoading = false;
  }

  protected override watches(): boolean {
    return false;
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    super.willUpdate(changed);
    if (changed.has("url") && this.url) this.frameLoading = true;
    if (changed.has("results")) this.page = 0;
  }

  private get win(): CwFloatWindow | null {
    return this.renderRoot.querySelector<CwFloatWindow>("cw-float-window");
  }

  /** Bring the window to the front and put focus in it. */
  focusWindow(): void {
    void this.updateComplete.then(() => {
      const w = this.win;
      void w?.updateComplete.then(() => w.focusTitle());
    });
  }

  close(): void {
    const t = this.trigger;
    this.remove();
    if (t?.isConnected) t.focus();
  }

  // ---------- list mode ----------

  private renderList() {
    const pages = pageCount(this.results.length, this.pageSize);
    const page = Math.min(this.page, pages - 1);
    return html`
      <div class="pager" role="group" aria-label="Result pages">
        <button class="btn" ?disabled=${page === 0} @click=${() => (this.page = page - 1)}>Previous</button>
        <span aria-live="polite">Page ${page + 1} of ${pages} (${this.results.length} granules)</span>
        <button class="btn" ?disabled=${page >= pages - 1} @click=${() => (this.page = page + 1)}>
          Next
        </button>
      </div>
      <ul class="results" aria-label="Search results">
        ${pageSlice(this.results, page, this.pageSize).map((r) => this.renderResult(r))}
      </ul>
      <div class="actions" role="group" aria-label="File list">
        <button class="btn" data-act="copy" @click=${() => this.onCopy()}>
          ${icon("copy")} Copy FTP list
        </button>
        <button
          class="btn"
          data-act="save"
          @click=${() => this.onSave(netcdfList(this.results), "CoastWatch_files.txt", "text/plain")}
        >
          ${icon("download")} Save FTP list
        </button>
        <button
          class="btn"
          data-act="wget"
          @click=${() => this.onSave(wgetList(this.results), "CoastWatch_wget_list.sh", "text/x-shellscript")}
        >
          Save wget script
        </button>
      </div>
    `;
  }

  private renderResult(r: L2Result) {
    const on = this.footprintId === r.dataId;
    const label = `${r.satellite} ${r.when}`.trim();
    return html`<li>
      ${
        r.thumbnail
          ? html`<img
              src=${r.thumbnail}
              loading="lazy"
              width="120"
              alt=${`Preview of ${label}`}
              referrerpolicy="no-referrer"
            />`
          : html`<div class="nothumb" aria-hidden="true"></div>`
      }
      <div class="info">
        <strong>${r.satellite || "Granule"}</strong>
        <span class="muted">${r.when} UTC</span>
        <span class="links">
          ${r.png ? html`<a href=${r.png} target="_blank" rel="noopener noreferrer" aria-label=${`PNG image, ${label}`}>PNG</a>` : nothing}
          ${r.netcdf ? html`<a href=${r.netcdf} target="_blank" rel="noopener noreferrer" aria-label=${`NetCDF file, ${label}`}>NetCDF</a>` : nothing}
          ${r.other.map((l) => html`<a href=${l.url} target="_blank" rel="noopener noreferrer" aria-label=${`${l.label}, ${label}`}>${l.label}</a>`)}
        </span>
        <button
          class="btn fp"
          aria-pressed=${on}
          aria-label=${`Show footprint, ${label}`}
          @click=${() => this.onFootprint(r)}
        >
          Show footprint
        </button>
      </div>
    </li>`;
  }

  // ---------- frame mode ----------

  private renderFrame() {
    return html`
      <div class="frame-wrap" data-role="frame-wrap">
        <p class="muted line" data-role="as-is">
          These are NOAA's own results, shown as-is. NOAA's page is not styled for this site.
        </p>
        <div class="frame">
          ${
            this.frameLoading
              ? html`<p class="loading" role="status" data-role="loading">Loading NOAA's results…</p>`
              : nothing
          }
          <iframe
            title="NOAA Level-1/2 search results"
            src=${this.url}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            referrerpolicy="no-referrer"
            @load=${() => (this.frameLoading = false)}
          ></iframe>
        </div>
        <p class="foot">
          <a href=${this.url} target="_blank" rel="noopener noreferrer" data-role="open-tab"
            >${icon("external")} Open in new tab</a
          >
        </p>
      </div>
    `;
  }

  override render() {
    const list = this.mode === "list";
    return html`<cw-float-window
      window-id="l2results"
      heading="Level-1/2 results"
      close-label="Close Level-1/2 results"
      .spec=${resolveWindow(this.ctx.config.app, "l2results")}
      .trigger=${this.trigger}
      @close=${(e: Event) => {
        e.preventDefault();
        this.close();
      }}
    >
      ${
        list
          ? html`<div class="list">
              <p class="msg" role="status" data-role="results-message">${this.message || nothing}</p>
              ${this.results.length ? this.renderList() : nothing}
            </div>`
          : this.renderFrame()
      }
    </cw-float-window>`;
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
      p {
        margin: 0;
      }
      .list {
        padding: 10px 12px 12px;
        display: grid;
        gap: 8px;
        align-content: start;
        font-size: 13px;
      }
      .msg {
        min-block-size: 1.4em;
        font-size: 12px;
      }
      .frame-wrap {
        display: flex;
        flex-direction: column;
        min-block-size: 0;
        block-size: 100%;
      }
      .line {
        padding: 6px 12px;
        font-size: 12px;
      }
      .frame {
        position: relative;
        flex: 1 1 auto;
        min-block-size: 120px;
        background: #ffffff;
        border-block: 1px solid var(--cw-border-soft);
      }
      iframe {
        position: absolute;
        inset: 0;
        inline-size: 100%;
        block-size: 100%;
        border: 0;
        background: #ffffff;
      }
      .loading {
        position: absolute;
        inset-block-start: 8px;
        inset-inline-start: 12px;
        z-index: 1;
        padding: 4px 10px;
        border-radius: 8px;
        background: var(--cw-surface-2);
        color: var(--cw-fg);
        border: 1px solid var(--cw-border);
        font-size: 12px;
      }
      .foot {
        padding: 4px 12px;
        font-size: 12px;
      }
      .foot a {
        color: var(--cw-accent);
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-block-size: 28px;
      }
      .foot svg.icon {
        inline-size: 14px;
        block-size: 14px;
      }
      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .btn {
        min-block-size: 36px;
      }
      .btn:disabled {
        opacity: 0.5;
        cursor: default;
      }
      .btn[aria-pressed="true"] {
        background: var(--cw-accent-bg);
        border-color: var(--cw-accent);
      }
      .pager {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        flex-wrap: wrap;
        font-size: 12px;
      }
      .results {
        list-style: none;
        margin: 8px 0;
        padding: 0;
        display: grid;
        gap: 8px;
      }
      .results li {
        display: flex;
        gap: 10px;
        padding: 6px;
        border: 1px solid var(--cw-border);
        border-radius: 8px;
        background: var(--cw-surface-2);
      }
      .results img,
      .nothumb {
        inline-size: 120px;
        block-size: 90px;
        object-fit: cover;
        flex: none;
        border-radius: 6px;
        background: var(--cw-surface-3);
      }
      .info {
        display: grid;
        gap: 4px;
        align-content: start;
        min-inline-size: 0;
      }
      .links {
        display: flex;
        gap: 12px;
      }
      a {
        color: var(--cw-accent);
      }
      @media (max-width: 640px) {
        .results li {
          flex-direction: column;
        }
        .results img,
        .nothumb {
          inline-size: 100%;
          block-size: auto;
          max-block-size: 220px;
        }
      }
    `,
  ];
}

customElements.define("cw-l2-results", CwL2Results);

/** The one open results window, or a new one appended to the page. */
export function openL2Results(ctx: CwL2Results["ctx"], trigger: HTMLElement | null): CwL2Results {
  let el = document.querySelector<CwL2Results>("cw-l2-results");
  if (!el) {
    el = document.createElement("cw-l2-results") as CwL2Results;
    el.ctx = ctx;
    el.trigger = trigger;
    document.body.appendChild(el);
  } else if (trigger) el.trigger = trigger;
  return el;
}
