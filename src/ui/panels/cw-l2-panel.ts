// Level-1/2 spatial search: draw a point or polygon (or type one), pick a spacecraft and product and
// a date range, then search NOAA's cwn_L2.cgi. With a relay the answer is parsed and listed here;
// without one (the default) the CGI's own results page opens in a new tab.
import { html, css, nothing } from "lit";
import { CwElement } from "../base";
import type { AppState, IsoDate, L2Product, L2SearchConfig } from "../../core/types";
import { latestDate } from "../../core/dates";
import { l2Tools } from "../../map/l2Tools";
import { extentTools } from "../../map/extentTools";
import { relayBase, relayFetch } from "../../services/relay";
import {
  buildFootprintUrl,
  buildSearchUrl,
  describeShape,
  findSpacecraft,
  netcdfList,
  normalizeRange,
  pageCount,
  pageSlice,
  parseFootprintKml,
  parseResultsHtml,
  pickProduct,
  ringFromExtent,
  validLonLat,
  wgetList,
  wrapLon,
  type L2Result,
  type L2Shape,
} from "../../services/l2search";
import { icon } from "../icons";
import { registerPanel } from "../panels";
import { hideDrawerForDrawing } from "../tools/dataAccessState";

type Status = "idle" | "loading" | "done" | "error";

export class CwL2Panel extends CwElement {
  static override properties = {
    ...CwElement.properties,
    spacecraftId: { state: true },
    productId: { state: true },
    shape: { state: true },
    lonText: { state: true },
    latText: { state: true },
    drawing: { state: true },
    touched: { state: true },
    range: { state: true },
    status: { state: true },
    results: { state: true },
    page: { state: true },
    footprintId: { state: true },
    notice: { state: true },
  };
  declare spacecraftId: string;
  declare productId: string;
  declare shape: L2Shape | null;
  declare lonText: string;
  declare latText: string;
  declare drawing: boolean;
  /** Once the user edits a date the pair stops following the app date. */
  declare touched: boolean;
  declare range: { from: string; to: string };
  declare status: Status;
  declare results: L2Result[];
  declare page: number;
  declare footprintId: string | null;
  declare notice: string;
  private uid = Math.random().toString(36).slice(2, 8);
  private run = 0;

  constructor() {
    super();
    this.spacecraftId = "";
    this.productId = "";
    this.shape = null;
    this.lonText = "";
    this.latText = "";
    this.drawing = false;
    this.touched = false;
    this.range = { from: "", to: "" };
    this.status = "idle";
    this.results = [];
    this.page = 0;
    this.footprintId = null;
    this.notice = "";
  }

  protected override watches(n: AppState, p: AppState): boolean {
    return n.date !== p.date;
  }

  // No disconnectedCallback cleanup on purpose: the drawer removes a closed panel from the DOM (phones
  // close it while the user draws), and the drawing must survive that. Esc or Reset cancels it.

  focusFirst(): void {
    this.renderRoot.querySelector<HTMLElement>("select, button:not([disabled])")?.focus();
  }

  private get cfg(): L2SearchConfig | undefined {
    return this.ctx.config.l2search;
  }

  private get dates(): { from: IsoDate; to: IsoDate } {
    const latest = latestDate();
    const d = this.ctx.store.get().date;
    return this.touched
      ? normalizeRange(this.range, latest, null, d)
      : normalizeRange({ from: d, to: d }, latest);
  }

  private get product(): L2Product | null {
    const sc = this.cfg && findSpacecraft(this.cfg, this.spacecraftId);
    return sc ? pickProduct(sc, this.productId) : null;
  }

  private get relayOn(): boolean {
    return relayBase(this.ctx.config.app) !== null;
  }

  // ---------- shape ----------

  private setShape(s: L2Shape | null, syncText = true) {
    this.shape = s;
    if (syncText) {
      this.lonText = s?.type === "point" ? s.lon.toFixed(3) : "";
      this.latText = s?.type === "point" ? s.lat.toFixed(3) : "";
    }
    l2Tools(this.ctx.map).showShape(s);
  }

  private draw(type: "point" | "polygon") {
    const tools = l2Tools(this.ctx.map);
    if (this.drawing) {
      tools.cancelDraw();
      this.drawing = false;
      return;
    }
    this.drawing = true;
    this.notice =
      type === "point"
        ? "Click the map to place the point. Esc cancels."
        : "Click each corner on the map, double-click to finish. Esc cancels.";
    const restore = hideDrawerForDrawing();
    const finish = () => {
      this.drawing = false;
      restore();
    };
    tools.draw(
      type,
      (s) => {
        this.setShape(s);
        this.notice = `${describeShape(s)}.`;
        finish();
      },
      () => {
        this.notice = "Drawing cancelled.";
        finish();
      },
    );
  }

  private onCoord(which: "lon" | "lat", v: string) {
    if (which === "lon") this.lonText = v;
    else this.latText = v;
    const lon = Number(this.lonText);
    const lat = Number(this.latText);
    if (this.lonText.trim() !== "" && this.latText.trim() !== "" && validLonLat(lon, lat)) {
      this.setShape({ type: "point", lon: wrapLon(lon), lat }, false);
      this.notice = "";
    } else if (this.lonText.trim() !== "" && this.latText.trim() !== "") {
      this.notice = "Longitude must be within ±180 and latitude within ±90.";
    }
  }

  private viewPolygon() {
    const e = extentTools(this.ctx.map).viewExtent();
    this.setShape({ type: "polygon", ring: ringFromExtent(e) });
    this.notice = `${describeShape(this.shape)}.`;
  }

  private viewCentre() {
    const [lon, lat] = this.ctx.store.get().view.center;
    this.setShape({ type: "point", lon: wrapLon(lon), lat });
    this.notice = `${describeShape(this.shape)}.`;
  }

  private reset() {
    l2Tools(this.ctx.map).cancelDraw();
    l2Tools(this.ctx.map).showFootprint(null);
    this.run++;
    this.drawing = false;
    this.setShape(null);
    this.touched = false;
    this.results = [];
    this.page = 0;
    this.status = "idle";
    this.footprintId = null;
    this.notice = "Search area and results cleared.";
  }

  // ---------- search ----------

  private searchUrl(offset = 0): string | null {
    const cfg = this.cfg;
    const product = this.product;
    if (!cfg || !product || !this.shape) return null;
    const { from, to } = this.dates;
    return buildSearchUrl(cfg.cgi.search, { shape: this.shape, product, from, to, offset });
  }

  private problem(): string {
    if (!this.shape) return "Draw a point or polygon, or type a point, first.";
    if (!this.product) return "Choose a spacecraft first.";
    return "";
  }

  private openResults() {
    const url = this.searchUrl();
    if (!url) {
      this.notice = this.problem();
      return;
    }
    window.open(url, "_blank", "noopener");
    this.notice = "Opened NOAA's results page in a new tab.";
  }

  private async search() {
    const bad = this.problem();
    if (bad) {
      this.notice = bad;
      return;
    }
    if (!this.relayOn) {
      this.openResults();
      return;
    }
    const url = this.searchUrl();
    if (!url) return;
    const id = ++this.run;
    l2Tools(this.ctx.map).showFootprint(null);
    this.footprintId = null;
    this.status = "loading";
    this.results = [];
    this.page = 0;
    this.notice = "Searching…";
    try {
      const res = await relayFetch(this.ctx.config.app, url);
      if (!res || !res.ok) throw new Error(res ? `HTTP ${res.status}` : "no relay");
      const parsed = parseResultsHtml(await res.text());
      if (id !== this.run) return;
      this.results = parsed.results;
      this.status = "done";
      this.notice = parsed.empty
        ? "No granules matched this area, product and date range."
        : `${parsed.results.length} granule${parsed.results.length === 1 ? "" : "s"} found.`;
    } catch (e) {
      if (id !== this.run) return;
      this.status = "error";
      this.notice = `The search failed (${e instanceof Error ? e.message : "error"}). Open the results in a new tab instead.`;
    }
  }

  private async toggleFootprint(r: L2Result) {
    const tools = l2Tools(this.ctx.map);
    if (this.footprintId === r.dataId) {
      tools.showFootprint(null);
      this.footprintId = null;
      this.notice = "Footprint hidden.";
      return;
    }
    const cfg = this.cfg;
    if (!cfg) return;
    try {
      const res = await relayFetch(this.ctx.config.app, buildFootprintUrl(cfg.cgi.footprint, r.dataId));
      if (!res || !res.ok) throw new Error(res ? `HTTP ${res.status}` : "no relay");
      const rings = parseFootprintKml(await res.text());
      if (!rings.length) throw new Error("no footprint in the answer");
      tools.showFootprint(rings);
      this.footprintId = r.dataId;
      this.notice = `Showing the footprint of ${r.when}.`;
    } catch (e) {
      this.notice = `Could not load the footprint (${e instanceof Error ? e.message : "error"}).`;
    }
  }

  // ---------- lists ----------

  private async copyList() {
    try {
      await navigator.clipboard.writeText(netcdfList(this.results));
      this.notice = `Copied ${this.results.filter((r) => r.netcdf).length} NetCDF URLs to the clipboard.`;
    } catch {
      this.notice = "Could not copy to the clipboard. Use Save list instead.";
    }
  }

  private save(text: string, name: string, type: string) {
    const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.notice = `Saved ${name}.`;
  }

  // ---------- dates ----------

  private onDate(which: "from" | "to", v: string) {
    const cur = this.dates;
    this.range = normalizeRange({ ...cur, [which]: v }, latestDate(), which, cur[which]);
    this.touched = true;
  }

  // ---------- render ----------

  private renderResults() {
    const size = this.cfg?.pageSize ?? 12;
    const pages = pageCount(this.results.length, size);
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
        ${pageSlice(this.results, page, size).map((r) => this.renderResult(r))}
      </ul>
      <div class="actions" role="group" aria-label="File list">
        <button class="btn" data-act="copy" @click=${() => this.copyList()}>
          ${icon("copy")} Copy FTP list
        </button>
        <button
          class="btn"
          data-act="save"
          @click=${() => this.save(netcdfList(this.results), "CoastWatch_files.txt", "text/plain")}
        >
          ${icon("download")} Save FTP list
        </button>
        <button
          class="btn"
          data-act="wget"
          @click=${() => this.save(wgetList(this.results), "CoastWatch_wget_list.sh", "text/x-shellscript")}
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
          @click=${() => this.toggleFootprint(r)}
        >
          Show footprint
        </button>
      </div>
    </li>`;
  }

  override render() {
    const cfg = this.cfg;
    if (!cfg)
      return html`<div class="body"><p class="muted">Level-1/2 search options are not configured.</p></div>`;
    const sc = findSpacecraft(cfg, this.spacecraftId);
    const product = this.product;
    const { from, to } = this.dates;
    const latest = latestDate();
    const u = this.uid;
    const groups = [...new Set(cfg.spacecraft.map((s) => s.group ?? ""))];
    return html`
      <div class="body">
        <p class="muted">Find Level-1/2 satellite granules that cover a point or an area.</p>

        <fieldset>
          <legend>1. Search area</legend>
          <div class="actions">
            <button
              class="btn"
              data-act="draw-point"
              aria-pressed=${this.drawing}
              @click=${() => this.draw("point")}
            >
              Draw point
            </button>
            <button
              class="btn"
              data-act="draw-polygon"
              aria-pressed=${this.drawing}
              @click=${() => this.draw("polygon")}
            >
              Draw polygon
            </button>
            <button class="btn" data-act="reset" @click=${() => this.reset()}>Reset</button>
          </div>
          <div class="coords">
            <label for="lon-${u}">Longitude</label>
            <input
              id="lon-${u}"
              type="number"
              step="any"
              inputmode="decimal"
              min="-180"
              max="180"
              .value=${this.lonText}
              @input=${(e: Event) => this.onCoord("lon", (e.target as HTMLInputElement).value)}
            />
            <label for="lat-${u}">Latitude</label>
            <input
              id="lat-${u}"
              type="number"
              step="any"
              inputmode="decimal"
              min="-90"
              max="90"
              .value=${this.latText}
              @input=${(e: Event) => this.onCoord("lat", (e.target as HTMLInputElement).value)}
            />
          </div>
          <div class="actions">
            <button class="btn" data-act="centre" @click=${() => this.viewCentre()}>
              Point at map centre
            </button>
            <button class="btn" data-act="view" @click=${() => this.viewPolygon()}>
              Polygon from map view
            </button>
          </div>
          <p class="muted summary" data-role="shape">${describeShape(this.shape)}</p>
        </fieldset>

        <fieldset>
          <legend>2. Spacecraft and product</legend>
          <label for="sc-${u}">Spacecraft</label>
          <select
            id="sc-${u}"
            .value=${this.spacecraftId}
            @change=${(e: Event) => {
              this.spacecraftId = (e.target as HTMLSelectElement).value;
              const s = findSpacecraft(cfg, this.spacecraftId);
              this.productId = s ? pickProduct(s).id : "";
            }}
          >
            <option value="">-- Choose spacecraft --</option>
            ${groups.map(
              (g) =>
                html`<optgroup label=${g || "Other"}>
                  ${cfg.spacecraft.filter((s) => (s.group ?? "") === g).map((s) => html`<option value=${s.id} ?selected=${s.id === this.spacecraftId}>${s.label}</option>`)}
                </optgroup>`,
            )}
          </select>
          ${
            sc
              ? html`<fieldset class="products">
                  <legend>Product</legend>
                  ${sc.products.map(
                    (p) =>
                      html`<label class="opt"
                        ><input
                          type="radio"
                          name="product-${u}"
                          value=${p.id}
                          .checked=${product?.id === p.id}
                          @change=${() => (this.productId = p.id)}
                        />
                        ${p.label}</label
                      >`,
                  )}
                </fieldset>`
              : html`<p class="muted">Choose a spacecraft to see its products.</p>`
          }
        </fieldset>

        <fieldset>
          <legend>3. Dates (UTC)</legend>
          <div class="coords">
            <label for="from-${u}">From</label>
            <input
              id="from-${u}"
              type="date"
              .value=${from}
              max=${latest}
              @change=${(e: Event) => this.onDate("from", (e.target as HTMLInputElement).value)}
            />
            <label for="to-${u}">To</label>
            <input
              id="to-${u}"
              type="date"
              .value=${to}
              min=${from}
              max=${latest}
              @change=${(e: Event) => this.onDate("to", (e.target as HTMLInputElement).value)}
            />
          </div>
        </fieldset>

        <div class="actions">
          <button
            class="btn primary"
            data-act="search"
            ?disabled=${this.status === "loading"}
            @click=${() => this.search()}
          >
            ${icon("search")} ${this.status === "loading" ? "Searching…" : "Search"}
          </button>
        </div>
        <p class="notice" role="status" data-role="notice">${this.notice || nothing}</p>

        <section aria-label="Search results">
          ${
            this.relayOn
              ? this.status === "done" && this.results.length
                ? this.renderResults()
                : nothing
              : html`<div class="note" data-role="no-relay">
                  <p>
                    NOAA's search service cannot be read from this site, so results are not listed here.
                    Search opens NOAA's own results page in a new tab.
                  </p>
                  <button class="btn" data-act="open" @click=${() => this.openResults()}>
                    ${icon("external")} Open results
                  </button>
                </div>`
          }
        </section>
      </div>
    `;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      :host {
        display: block;
      }
      .body {
        display: grid;
        gap: 10px;
        padding: 12px;
        font-size: 13px;
      }
      p {
        margin: 0;
      }
      fieldset {
        border: 1px solid var(--cw-border);
        border-radius: 10px;
        margin: 0;
        padding: 6px 10px 10px;
        display: grid;
        gap: 6px;
        min-inline-size: 0;
      }
      legend {
        padding: 0 4px;
        font-weight: 600;
      }
      .products {
        border-style: dashed;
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
      .coords {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 6px 8px;
        align-items: center;
      }
      input[type="number"],
      input[type="date"],
      select {
        inline-size: 100%;
        min-inline-size: 0;
        min-block-size: 32px;
        padding: 2px 6px;
        border: 1px solid var(--cw-border);
        border-radius: 6px;
        background: var(--cw-surface-2);
      }
      .opt {
        display: flex;
        align-items: center;
        gap: 8px;
        min-block-size: 28px;
        cursor: pointer;
      }
      .summary {
        font-size: 12px;
      }
      .notice {
        min-block-size: 1.4em;
        font-size: 12px;
      }
      .note {
        display: grid;
        gap: 8px;
        padding: 8px 10px;
        border-radius: 8px;
        background: var(--cw-warn-bg);
        border: 1px solid var(--cw-border);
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

customElements.define("cw-l2-panel", CwL2Panel);
registerPanel({
  id: "l2search",
  label: "Level-1/2 search",
  icon: "footprint",
  tag: "cw-l2-panel",
  order: 35,
  module: "l2search",
  key: "s",
});
