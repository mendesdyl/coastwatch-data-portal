// Time series at a point (the original's per-layer ⌖ tool). Pick a point (click the map, type lat/lon, or use
// the map centre) and a date window (default: the selected date minus 15 days up to the selected date, never
// after the latest selectable date).
//   - Without the relay: ERDDAP draws the graph; it is shown as an <img> (no CORS needed) with CSV, JSON
//     and Open in ERDDAP links.
//   - With the relay: the JSON is fetched through relayFetch and drawn as an SVG line chart, with an
//     accessible data table. "Keep earlier series" overlays another point or window (same units).
// Hosted in a movable <cw-float-window> (id "timeseries"; size from app.json ui.windows); a bottom sheet on phones.
// The end date never goes past ERDDAP's newest date for the dataset (snapshots/erddap.json, loaded with the
// tool): NOAA's ERDDAP copy can lag the map, and ERDDAP refuses a window that ends after its data.
import { css, html, nothing, svg } from "lit";
import { CwElement } from "../base";
import { latestDate, shortDateLabel } from "../../core/dates";
import type { LayerConfig, LayerInstance, LonLat } from "../../core/types";
import { pointQuery, type PointQuery } from "../../map/pointQuery";
import { coordLabel } from "./cw-point-popup";
import { formatCoord } from "../../services/dataAccess";
import { relayBase, relayFetch } from "../../services/relay";
import {
  clampWindow,
  initialWindow,
  normalizePoint,
  parseErddapJson,
  seriesErddapNewest,
  timeseriesUrl,
  type Series,
  type SeriesRequest,
} from "../../services/timeseries";
import { resolveWindow } from "../../core/ui";
import type { ErddapCoverage } from "../../services/snapshots";
import "../cw-float-window";
import type { CwFloatWindow } from "../cw-float-window";
import { icon } from "../icons";
import { renderUnits, unitStyles } from "../tooltip";
import { hideDrawerForDrawing } from "./dataAccessState";
import { buildChart, type ChartSeries } from "./lineChart";

const BOX = { width: 640, height: 300, margin: { top: 12, right: 14, bottom: 34, left: 58 } };
const PICK_STATUS = "timeseries-pick";

interface Kept extends ChartSeries {
  units: string;
}

export class CwTimeseries extends CwElement {
  static override properties = {
    ...CwElement.properties,
    inst: { attribute: false },
    cfg: { attribute: false },
    trigger: { attribute: false },
    erddap: { attribute: false },
    lat: { state: true },
    lon: { state: true },
    start: { state: true },
    end: { state: true },
    applied: { state: true },
    error: { state: true },
    notice: { state: true },
    picking: { state: true },
    loading: { state: true },
    keep: { state: true },
    series: { state: true },
    hover: { state: true },
    imgFailed: { state: true },
  };
  declare inst: LayerInstance;
  declare cfg: LayerConfig;
  declare trigger: HTMLElement;
  /** ERDDAP's newest times (snapshots/erddap.json), null when unknown. Set by the button that opens the tool. */
  declare erddap: Record<string, ErddapCoverage> | null;
  declare lat: string;
  declare lon: string;
  declare start: string;
  declare end: string;
  declare applied: SeriesRequest | null;
  declare error: string;
  declare notice: string;
  declare picking: boolean;
  declare loading: boolean;
  declare keep: boolean;
  declare series: Kept[];
  declare hover: { x: number; y: number; text: string } | null;
  declare imgFailed: boolean;

  constructor() {
    super();
    this.erddap = null;
    this.lat = "";
    this.lon = "";
    this.start = "";
    this.end = "";
    this.applied = null;
    this.error = "";
    this.notice = "";
    this.picking = false;
    this.loading = false;
    this.keep = false;
    this.series = [];
    this.hover = null;
    this.imgFailed = false;
  }

  // The tool holds its own window and point; app state changes do not move them.
  protected override watches(): boolean {
    return false;
  }

  private q: PointQuery | null = null;
  private abort: AbortController | null = null;
  private initialised = false;
  private offLayers: (() => void) | null = null;

  /** Latest date this layer can show: today, or its newest file when the snapshot knows it. */
  private latestAllowed(): string {
    const today = latestDate();
    const layerLatest = this.ctx.latest.latestFor(this.cfg.id)?.latest;
    return layerLatest && layerLatest < today ? layerLatest : today;
  }

  /** Latest end date for the series: `latestAllowed()`, or ERDDAP's newest date when its copy ends earlier. */
  private cap(): { date: string; erddap: boolean } {
    const base = this.latestAllowed();
    const newest = seriesErddapNewest(this.cfg, this.erddap);
    return newest && newest < base ? { date: newest, erddap: true } : { date: base, erddap: false };
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    super.willUpdate(changed);
    if (this.initialised || !this.ctx || !this.cfg) return;
    this.initialised = true;
    this.q = pointQuery(this.ctx.map);
    const [lon, lat] = normalizePoint(...(this.q.lastPoint() ?? this.q.centre()));
    this.lon = formatCoord(lon);
    this.lat = formatCoord(lat);
    const st = this.ctx.store.get();
    const w = initialWindow(
      this.inst.date ?? st.date,
      this.inst.date ? null : st.dateEnd,
      this.latestAllowed(),
    );
    this.start = w.start;
    this.end = w.end;
    this.apply();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener("keydown", this.onKey, true);
    // The window goes with its layer (and takes its marker); focus stays where the user removed it from.
    this.offLayers = this.ctx?.store.subscribe((next) => {
      if (!next.layers.some((l) => l.uid === this.inst.uid)) this.remove();
    }) as () => void;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener("keydown", this.onKey, true);
    this.offLayers?.();
    this.abort?.abort();
    this.q?.cancelPick();
    this.q?.setMarker("series", null);
    this.ctx?.status.clearFor(PICK_STATUS);
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || this.q?.isPicking()) return; // picking owns its own Esc
    e.stopPropagation();
    e.preventDefault();
    this.close();
  };

  close(): void {
    const t = this.trigger;
    this.remove();
    if (t?.isConnected) t.focus();
  }

  focusFirst(): void {
    const win = this.renderRoot.querySelector<CwFloatWindow>("cw-float-window");
    void win?.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>("#ts-lat")?.focus());
  }

  private get relay(): boolean {
    return relayBase(this.ctx.config.app) !== null;
  }

  // ----- point and window -----

  private async pick(): Promise<void> {
    if (!this.q) return;
    this.picking = true;
    const reopen = hideDrawerForDrawing(); // on phones the drawer covers the map
    const id = this.ctx.status.push({
      level: "info",
      text: "Click the map to choose the point. Esc cancels.",
      uid: PICK_STATUS,
    });
    void id;
    const p = await this.q.pick();
    this.ctx.status.clearFor(PICK_STATUS);
    this.picking = false;
    reopen();
    if (p) this.setPoint(p, true);
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLElement>(p ? "#ts-show" : "#ts-pick")?.focus();
  }

  private setPoint([lon, lat]: LonLat, run: boolean): void {
    const [x, y] = normalizePoint(lon, lat);
    this.lon = formatCoord(x);
    this.lat = formatCoord(y);
    if (run) this.apply();
  }

  private centre = () => {
    if (this.q) this.setPoint(this.q.centre(), true);
  };

  /** Read the form, then show the series for it. */
  private apply = (): void => {
    const lat = Number(this.lat);
    const lon = Number(this.lon);
    if (this.lat.trim() === "" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      this.error = "Latitude must be a number from -90 to 90.";
      return;
    }
    if (this.lon.trim() === "" || !Number.isFinite(lon) || lon < -180 || lon > 360) {
      this.error = "Longitude must be a number from -180 to 180.";
      return;
    }
    if (!this.start || !this.end) {
      this.error = "Choose a start and an end date.";
      return;
    }
    this.error = "";
    const cap = this.cap();
    const w = clampWindow({ start: this.start, end: this.end }, cap.date);
    this.start = w.start;
    this.end = w.end;
    this.notice = !w.changed
      ? ""
      : cap.erddap
        ? `Dates adjusted to ${w.start} to ${w.end}: ERDDAP has this product up to ${shortDateLabel(cap.date, w.end)}.`
        : `Dates adjusted to ${w.start} to ${w.end} (no data after ${cap.date}).`;
    const [x, y] = normalizePoint(lon, lat);
    this.lon = formatCoord(x);
    this.lat = formatCoord(y);
    this.applied = { start: w.start, end: w.end, lat: y, lon: x };
    this.imgFailed = false;
    this.q?.setMarker("series", [x, y]);
    if (this.relay) void this.load(this.applied);
  };

  private onSubmit = (e: Event) => {
    e.preventDefault();
    this.apply();
  };

  // ----- relay data -----

  private async load(req: SeriesRequest): Promise<void> {
    const url = timeseriesUrl(this.cfg, req, "json");
    if (!url) return;
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    this.loading = true;
    try {
      const res = await relayFetch(this.ctx.config.app, url, { signal: abort.signal });
      if (!res) return;
      if (!res.ok)
        throw new Error(res.status === 404 ? "no data for this point and window" : `HTTP ${res.status}`);
      const s: Series = parseErddapJson(await res.text());
      const label = `${this.cfg.shortTitle ?? this.cfg.title}, ${coordLabel(req.lon, req.lat)}, ${req.start} to ${req.end}`;
      const entry: Kept = { label, times: s.times, values: s.values, units: s.units };
      const same = this.series.filter((k) => k.units === entry.units && k.label !== label);
      this.notice =
        this.keep && this.series.length && same.length !== this.series.filter((k) => k.label !== label).length
          ? `Earlier series with other units were replaced (a chart has one scale).`
          : this.notice;
      this.series = this.keep ? [...same, entry].slice(-6) : [entry];
      this.error = "";
    } catch (e) {
      if (abort.signal.aborted) return;
      this.error = `Could not read the series through the relay (${e instanceof Error ? e.message : "request failed"}). ERDDAP's own graph is shown instead.`;
      this.series = this.keep ? this.series : [];
    } finally {
      if (this.abort === abort) this.loading = false;
    }
  }

  // ----- rendering -----

  private links(req: SeriesRequest) {
    const out = [
      { label: "CSV", url: timeseriesUrl(this.cfg, req, "csv") },
      { label: "JSON", url: timeseriesUrl(this.cfg, req, "json") },
      { label: "Open in ERDDAP", url: timeseriesUrl(this.cfg, req, "graph") },
    ].filter((l): l is { label: string; url: string } => l.url !== null);
    return html`<p class="links">
      ${out.map(
        (l) =>
          html`<a
            href=${l.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label=${l.label === "Open in ERDDAP" ? `Open in ERDDAP: ${this.cfg.title}` : `${l.label} (ERDDAP): ${this.cfg.title}`}
            >${l.label}${l.label === "Open in ERDDAP" ? icon("external") : nothing}</a
          >`,
      )}
    </p>`;
  }

  private chartView() {
    const chart = buildChart(this.series, BOX);
    const { width, height, margin } = BOX;
    const units = this.series[0]?.units ?? "";
    const onMove = (e: PointerEvent) => {
      const el = e.currentTarget as SVGSVGElement;
      const r = el.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * width;
      let best: { x: number; y: number; time: string; value: number } | null = null;
      for (const l of chart.lines)
        for (const p of l.points) if (!best || Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
      this.hover = best
        ? {
            x: best.x,
            y: best.y,
            text: `${best.time.slice(0, 16).replace("T", " ")} UTC: ${best.value}${units ? ` ${units}` : ""}`,
          }
        : null;
    };
    return html`<figure class="chart">
      <svg
        viewBox=${`0 0 ${width} ${height}`}
        role="img"
        aria-label=${`Line chart: ${this.series.map((s) => s.label).join("; ")}. The data table below has every value.`}
        @pointermove=${onMove}
        @pointerleave=${() => (this.hover = null)}
      >
        ${chart.yTicks.map(
          (
            t,
          ) => svg`<line class="grid" x1=${margin.left} x2=${width - margin.right} y1=${t.y} y2=${t.y}></line>
            <text class="tick" x=${margin.left - 6} y=${t.y + 4} text-anchor="end">${t.label}</text>`,
        )}
        ${chart.xTicks.map(
          (t) =>
            svg`<text class="tick" x=${t.x} y=${height - margin.bottom + 16} text-anchor="middle">${t.label}</text>`,
        )}
        <line
          class="axis"
          x1=${margin.left}
          x2=${margin.left}
          y1=${margin.top}
          y2=${height - margin.bottom}
        ></line>
        <line
          class="axis"
          x1=${margin.left}
          x2=${width - margin.right}
          y1=${height - margin.bottom}
          y2=${height - margin.bottom}
        ></line>
        ${
          units
            ? svg`<text class="tick" transform=${`translate(12 ${(height - margin.bottom + margin.top) / 2}) rotate(-90)`} text-anchor="middle">${units}</text>`
            : nothing
        }
        ${chart.lines.map(
          (l, i) => svg`<path class=${`line s${i % 6}`} d=${l.d}></path>
            ${l.points.length < 40 ? l.points.map((p) => svg`<circle class=${`dot s${i % 6}`} cx=${p.x} cy=${p.y} r="2.5"></circle>`) : nothing}`,
        )}
        ${
          this.hover
            ? svg`<line class="guide" x1=${this.hover.x} x2=${this.hover.x} y1=${margin.top} y2=${height - margin.bottom}></line>
              <circle class="hit" cx=${this.hover.x} cy=${this.hover.y} r="4.5"></circle>`
            : nothing
        }
      </svg>
      <figcaption class="readout" aria-hidden="true">
        ${this.hover ? this.hover.text : "Hover the chart to read a value."}
      </figcaption>
      <ul class="legend">
        ${this.series.map((s, i) => html`<li><span class=${`swatch s${i % 6}`} aria-hidden="true"></span>${s.label}</li>`)}
      </ul>
    </figure>`;
  }

  private tableView() {
    const times = [...new Set(this.series.flatMap((s) => s.times))].sort();
    const maps = this.series.map((s) => new Map(s.times.map((t, i) => [t, s.values[i]])));
    const units = this.series[0]?.units;
    return html`<details class="table">
      <summary>Data table (${times.length} rows)</summary>
      <div class="scroll" tabindex="0" role="region" aria-label="Time series data table">
        <table>
          <thead>
            <tr>
              <th scope="col">Time (UTC)</th>
              ${this.series.map((s) => html`<th scope="col">${s.label}${units ? html` (${renderUnits(this.ctx.config, units, { hiddenName: true })})` : nothing}</th>`)}
            </tr>
          </thead>
          <tbody>
            ${times.map(
              (t) =>
                html`<tr>
                  <th scope="row">${t.slice(0, 16).replace("T", " ")}</th>
                  ${maps.map((m) => html`<td>${m.get(t) ?? "no data"}</td>`)}
                </tr>`,
            )}
          </tbody>
        </table>
      </div>
    </details>`;
  }

  private resultView() {
    const req = this.applied;
    if (!req) return nothing;
    const png = timeseriesUrl(this.cfg, req, "png");
    const showChart = this.relay && this.series.length > 0;
    const alt = `Time series of ${this.cfg.title} at ${coordLabel(req.lon, req.lat)}, ${req.start} to ${req.end}, drawn by ERDDAP`;
    return html`<div class="result" aria-live="polite" aria-busy=${this.loading}>
      ${this.loading ? html`<p class="muted" role="status">Loading the series…</p>` : nothing}
      ${showChart ? html`${this.chartView()}${this.tableView()}` : nothing}
      ${
        !showChart && !this.loading && png
          ? this.imgFailed
            ? html`<p class="err" role="alert">
                ERDDAP could not draw this graph (no data for this point and window, or it is unavailable).
                Try another point or dates, or open it in ERDDAP.
              </p>`
            : html`<img
                class="png"
                src=${png}
                alt=${alt}
                referrerpolicy="no-referrer"
                @error=${() => (this.imgFailed = true)}
              />`
          : nothing
      }
      ${this.links(req)}
      ${!this.relay ? html`<p class="muted small">The graph is drawn by NOAA's ERDDAP server. Use the CSV or JSON links for the values.</p>` : nothing}
    </div>`;
  }

  override render() {
    const latest = this.cap().date;
    return html`<cw-float-window
      window-id="timeseries"
      .heading=${`Time series: ${this.cfg.title}`}
      close-label="Close time series"
      .spec=${resolveWindow(this.ctx.config.app, "timeseries")}
      .trigger=${this.trigger}
      ?hidden=${this.picking}
      @close=${(e: Event) => {
        e.preventDefault();
        this.close();
      }}
    >
      <div class="panel">
        <form @submit=${this.onSubmit} novalidate>
          <fieldset>
            <legend>Point</legend>
            <div class="grid2">
              <label
                >Latitude<input
                  id="ts-lat"
                  type="number"
                  step="any"
                  min="-90"
                  max="90"
                  inputmode="decimal"
                  .value=${this.lat}
                  @input=${(e: Event) => (this.lat = (e.target as HTMLInputElement).value)}
              /></label>
              <label
                >Longitude<input
                  id="ts-lon"
                  type="number"
                  step="any"
                  min="-180"
                  max="360"
                  inputmode="decimal"
                  .value=${this.lon}
                  @input=${(e: Event) => (this.lon = (e.target as HTMLInputElement).value)}
              /></label>
            </div>
            <div class="row">
              <button type="button" id="ts-pick" class="btn" @click=${() => void this.pick()}>
                Pick on map
              </button>
              <button type="button" id="ts-centre" class="btn" @click=${this.centre}>Use map centre</button>
            </div>
          </fieldset>
          <fieldset>
            <legend>Dates (UTC)</legend>
            <div class="grid2">
              <label
                >Start<input
                  id="ts-start"
                  type="date"
                  max=${latest}
                  .value=${this.start}
                  @input=${(e: Event) => (this.start = (e.target as HTMLInputElement).value)}
              /></label>
              <label
                >End<input
                  id="ts-end"
                  type="date"
                  max=${latest}
                  .value=${this.end}
                  @input=${(e: Event) => (this.end = (e.target as HTMLInputElement).value)}
              /></label>
            </div>
          </fieldset>
          ${
            this.relay
              ? html`<label class="check"
                  ><input
                    type="checkbox"
                    .checked=${this.keep}
                    @change=${(e: Event) => (this.keep = (e.target as HTMLInputElement).checked)}
                  />
                  Keep earlier series on the chart</label
                >`
              : nothing
          }
          <div class="row">
            <button type="submit" id="ts-show" class="btn primary">Show time series</button>
          </div>
        </form>
        <p class="msg err" role="alert">${this.error || nothing}</p>
        <p class="msg muted" role="status">${this.notice || nothing}</p>
        ${this.resultView()}
      </div>
    </cw-float-window>`;
  }

  static override styles = [
    ...CwElement.styles,
    unitStyles,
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
      .panel {
        padding: 8px 12px 12px;
        display: grid;
        gap: 8px;
        align-content: start;
        font-size: 13px;
      }
      form {
        display: grid;
        gap: 8px;
      }
      fieldset {
        margin: 0;
        padding: 6px 8px 8px;
        border: 1px solid var(--cw-border-soft);
        border-radius: 8px;
        display: grid;
        gap: 6px;
      }
      legend {
        padding: 0 4px;
        font-weight: 600;
      }
      .grid2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }
      label {
        display: grid;
        gap: 2px;
        min-inline-size: 0;
      }
      input[type="number"],
      input[type="date"] {
        inline-size: 100%;
        min-inline-size: 0;
      }
      .check {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .btn {
        min-block-size: 36px;
      }
      .msg {
        margin: 0;
        min-block-size: 0;
      }
      .err {
        color: var(--cw-error);
      }
      .small {
        font-size: 12px;
        margin: 0;
      }
      .result {
        display: grid;
        gap: 8px;
      }
      img.png {
        inline-size: 100%;
        block-size: auto;
        border-radius: 8px;
        background: #ffffff;
        border: 1px solid var(--cw-border-soft);
      }
      .links {
        margin: 0;
        display: flex;
        flex-wrap: wrap;
        gap: 6px 14px;
      }
      .links a {
        color: var(--cw-accent);
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-block-size: 28px;
      }
      .links svg.icon {
        inline-size: 14px;
        block-size: 14px;
      }
      figure.chart {
        margin: 0;
        display: grid;
        gap: 4px;
      }
      svg {
        inline-size: 100%;
        block-size: auto;
        touch-action: pan-y;
      }
      .grid {
        stroke: var(--cw-border-soft);
      }
      .axis {
        stroke: var(--cw-fg-muted);
      }
      .tick {
        fill: var(--cw-fg-muted);
        font-size: 11px;
      }
      .guide {
        stroke: var(--cw-fg-muted);
        stroke-dasharray: 3 3;
      }
      .hit {
        fill: none;
        stroke: var(--cw-fg);
        stroke-width: 2;
      }
      .line {
        fill: none;
        stroke-width: 2;
        stroke-linejoin: round;
      }
      .s0 {
        --c: light-dark(#005ea2, #4cc2ff);
      }
      .s1 {
        --c: light-dark(#b35c00, #ffb454);
      }
      .s2 {
        --c: light-dark(#1b7a3a, #6fdc8c);
      }
      .s3 {
        --c: light-dark(#8a2be2, #c39bff);
      }
      .s4 {
        --c: light-dark(#b3261e, #ff8a80);
      }
      .s5 {
        --c: light-dark(#5b6b7a, #b0bcc8);
      }
      .line {
        stroke: var(--c);
      }
      .dot {
        fill: var(--c);
      }
      .swatch {
        display: inline-block;
        inline-size: 14px;
        block-size: 4px;
        border-radius: 2px;
        background: var(--c);
        margin-inline-end: 6px;
        vertical-align: middle;
      }
      .readout {
        min-block-size: 1.4em;
        font-size: 12px;
        color: var(--cw-fg-muted);
      }
      .legend {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 2px;
        font-size: 12px;
      }
      details.table summary {
        cursor: pointer;
        min-block-size: 28px;
      }
      .scroll {
        max-block-size: 220px;
        overflow: auto;
        border: 1px solid var(--cw-border-soft);
        border-radius: 6px;
      }
      table {
        border-collapse: collapse;
        inline-size: 100%;
        font-size: 12px;
      }
      th,
      td {
        padding: 3px 8px;
        text-align: start;
        border-block-end: 1px solid var(--cw-border-soft);
        white-space: nowrap;
      }
      thead th {
        position: sticky;
        inset-block-start: 0;
        background: var(--cw-surface-2);
      }
    `,
  ];
}

customElements.define("cw-timeseries", CwTimeseries);
