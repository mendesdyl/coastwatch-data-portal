// The toolkit graph window: one movable <cw-float-window> (id "toolkitchart", size from app.json
// ui.windows) showing the selected record's graphs (Annual / Monthly / By month, trend line, outline,
// chart and data table). The drawer panel keeps the module picker, record list and layers. The window
// is opened by toolkit.select() (list or map click), reused for the next record, and closed with its
// button or Esc; closing clears nothing but the window. A bottom sheet on phones (the window's own rule).
import { css, html, nothing, type TemplateResult } from "lit";
import { CwElement } from "../base";
import type { ToolkitGraph, ToolkitModule } from "../../core/types";
import { resolveWindow } from "../../core/ui";
import { fillTemplate, graphData, MONTH_NAMES, type SeriesSnapshot } from "../../services/toolkit";
import type { AppContext } from "../context";
import "../cw-float-window";
import { icon } from "../icons";
import "./cw-series-chart";
import { toolkit, type ToolkitRecord } from "./toolkitState";

/** The focused element, looking through shadow roots (the drawer panel lives in several). */
function deepActive(): HTMLElement | null {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el instanceof HTMLElement && el !== document.body ? el : null;
}

export class CwToolkitChart extends CwElement {
  static override properties = {
    ...CwElement.properties,
    trigger: { attribute: false },
    tick: { state: true },
    records: { state: true },
    seriesSnap: { state: true },
    graph: { state: true },
    month: { state: true },
    trend: { state: true },
  };
  declare trigger: HTMLElement | null;
  declare tick: number;
  declare records: ToolkitRecord[];
  declare seriesSnap: SeriesSnapshot | null | undefined;
  declare graph: string;
  declare month: number;
  declare trend: boolean;
  private loadedFor = "";
  private selKey = "";
  private off: (() => void) | null = null;

  constructor() {
    super();
    this.trigger = null;
    this.tick = 0;
    this.records = [];
    this.seriesSnap = undefined;
    this.graph = "";
    this.month = 1;
    this.trend = false;
  }

  protected override watches(): boolean {
    return false;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.off = toolkit.subscribe(() => {
      this.tick++;
      const sel = toolkit.selection();
      const key = sel ? `${sel.moduleId}/${sel.id}` : "";
      if (key !== this.selKey) this.graph = "";
      this.selKey = key;
    });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.off?.();
  }

  private get module(): ToolkitModule | undefined {
    const sel = toolkit.selection();
    return this.ctx.config.toolkit?.modules.find((m) => m.id === sel?.moduleId);
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    super.willUpdate(changed);
    const m = this.ctx && this.module;
    if (!m || this.loadedFor === m.id) return;
    this.loadedFor = m.id;
    this.records = [];
    this.seriesSnap = undefined;
    void toolkit.records(m).then((r) => (this.records = r));
    void toolkit.series(m).then((s) => (this.seriesSnap = s));
  }

  private body(m: ToolkitModule, rec: ToolkitRecord): TemplateResult | typeof nothing {
    const s = m.series;
    const g0 = s?.graphs[0];
    if (!s || !g0) return nothing;
    const graphs = s.graphs;
    const g: ToolkitGraph = graphs.find((x) => x.id === this.graph) ?? g0;
    const outline = toolkit.outline();
    const key = `${m.id}/${rec.id}`;
    const outlineOn = outline.key === key && (outline.state === "on" || outline.state === "loading");
    const title = fillTemplate(g.title.replace("{month}", MONTH_NAMES[this.month - 1] ?? ""), rec);
    let chart: TemplateResult;
    if (this.seriesSnap === undefined)
      chart = html`<p class="note" role="status">Loading the graph data…</p>`;
    else if (this.seriesSnap === null || !this.seriesSnap.series[rec.id])
      chart = html`<p class="note" role="status">
        The graph data for this ${m.noun ?? "record"} is not available yet (the scheduled snapshot has not
        run).
        ${
          s.origin
            ? html`The values are in
                <a href=${s.origin} target="_blank" rel="noopener"
                  >the source CSV file<span class="visually-hidden"> (opens in a new tab)</span
                  >${icon("external")}</a
                >.`
            : nothing
        }
      </p>`;
    else {
      const data = graphData(this.seriesSnap, rec.id, g, s, this.month);
      chart = html`<cw-series-chart
        .ctx=${this.ctx}
        .heading=${title}
        .valueLabel=${s.valueLabel}
        .axisLabel=${s.axisLabel}
        .unit=${s.unit ?? ""}
        .data=${data}
        .trend=${Boolean(g.trend && this.trend)}
        .lines=${g.lines !== false}
        .yMin=${s.yMin}
        .yMax=${s.yMax}
      ></cw-series-chart>`;
    }
    return html`<div class="content" aria-live="polite">
      <div class="row" role="group" aria-label="Graph type">
        ${graphs.map(
          (x) =>
            html`<button
              type="button"
              class="btn"
              aria-pressed=${x.id === g.id}
              @click=${() => (this.graph = x.id)}
            >
              ${x.label}
            </button>`,
        )}
      </div>
      <div class="row">
        ${
          g.pickMonth
            ? html`<label class="inline"
                >Month
                <select
                  id="tk-month"
                  @change=${(e: Event) => (this.month = Number((e.target as HTMLSelectElement).value))}
                >
                  ${MONTH_NAMES.map((n, i) => html`<option value=${i + 1} ?selected=${this.month === i + 1}>${n}</option>`)}
                </select>
              </label>`
            : nothing
        }
        ${
          g.trend
            ? html`<button
                type="button"
                class="btn"
                aria-pressed=${this.trend}
                @click=${() => (this.trend = !this.trend)}
              >
                Trend line
              </button>`
            : nothing
        }
        ${
          m.extent
            ? html`<button
                type="button"
                class="btn"
                aria-pressed=${outlineOn}
                @click=${() => void toolkit.toggleOutline(m)}
              >
                Outline on map
              </button>`
            : nothing
        }
      </div>
      ${
        outline.state === "error" && outline.key === key
          ? html`<p class="note" role="status">The outline could not be loaded.</p>`
          : nothing
      }
      ${chart}
    </div>`;
  }

  override render() {
    const m = this.module;
    const sel = toolkit.selection();
    const rec = sel && this.records.find((r) => r.id === sel.id);
    const name = m && rec ? fillTemplate(m.labelTemplate ?? "{id}", rec) : (sel?.id ?? "");
    return html`<cw-float-window
      window-id="toolkitchart"
      .heading=${name}
      close-label="Close graph"
      .spec=${resolveWindow(this.ctx.config.app, "toolkitchart")}
      .trigger=${this.trigger}
      @close=${(e: Event) => {
        e.preventDefault();
        const t = this.trigger;
        toolkit.closeChart();
        if (t?.isConnected) t.focus();
      }}
    >
      ${m && rec ? this.body(m, rec) : html`<p class="note" role="status">Loading…</p>`}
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
      .content {
        padding: 8px 12px 16px;
        font-size: 14px;
        line-height: 1.45;
      }
      .note {
        color: var(--cw-fg-muted);
        font-size: 13px;
        margin: 6px 12px;
      }
      .content .note {
        margin: 6px 0;
      }
      .row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
        margin-block: 6px;
      }
      .inline {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .btn[aria-pressed="true"] {
        background: var(--cw-accent-bg);
        color: var(--cw-accent);
        border-color: var(--cw-accent);
      }
      a {
        color: var(--cw-accent);
      }
      a svg.icon {
        inline-size: 14px;
        block-size: 14px;
      }
    `,
  ];
}

customElements.define("cw-toolkit-chart", CwToolkitChart);

let host: CwToolkitChart | null = null;

/** Open and close the graph window as the toolkit state changes. Call once at start-up. */
export function bindToolkitChart(ctx: AppContext): void {
  toolkit.subscribe(() => {
    const want = toolkit.chartOpen() && toolkit.selection() !== null;
    if (want && !host?.isConnected) {
      host = document.createElement("cw-toolkit-chart") as CwToolkitChart;
      host.ctx = ctx;
      host.trigger = deepActive();
      document.body.appendChild(host);
    } else if (!want && host) {
      host.remove();
      host = null;
    }
  });
}
