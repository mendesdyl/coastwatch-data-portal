// A graph of one record's series (toolkit): points with optional line, ± error whiskers, a linear-regression
// trend line, a hover read-out and a data table. Hand-rolled SVG on tools/lineChart.ts (no chart library).
import { css, html, nothing, svg } from "lit";
import { CwElement } from "../base";
import { linearRegression, trendText, yearToIso, type GraphData } from "../../services/toolkit";
import { buildChart, type ChartSeries } from "./lineChart";

const MARGIN = { top: 12, right: 14, bottom: 34, left: 52 };
const FALLBACK_WIDTH = 560;
const MIN_WIDTH = 240;

/** Chart box for a container `width` px wide: the SVG viewBox follows the width so text keeps its size. */
export function chartBox(width: number) {
  const w = Math.max(MIN_WIDTH, Math.round(width) || FALLBACK_WIDTH);
  return { width: w, height: Math.min(420, Math.max(200, Math.round(w * 0.5))), margin: MARGIN };
}

export class CwSeriesChart extends CwElement {
  static override properties = {
    ...CwElement.properties,
    heading: {},
    valueLabel: {},
    axisLabel: {},
    unit: {},
    data: { attribute: false },
    trend: { type: Boolean },
    lines: { type: Boolean },
    yMin: { type: Number },
    yMax: { type: Number },
    hover: { state: true },
    boxWidth: { state: true },
  };
  declare heading: string;
  declare valueLabel: string;
  declare axisLabel: string;
  declare unit: string;
  declare data: GraphData;
  declare trend: boolean;
  declare lines: boolean;
  declare yMin: number | undefined;
  declare yMax: number | undefined;
  declare hover: { x: number; y: number; text: string } | null;
  declare boxWidth: number;
  private ro: ResizeObserver | null = null;

  constructor() {
    super();
    this.heading = "";
    this.valueLabel = "Value";
    this.axisLabel = "";
    this.unit = "";
    this.data = { times: [], values: [], errors: [], years: [] };
    this.trend = false;
    this.lines = true;
    this.hover = null;
    this.boxWidth = FALLBACK_WIDTH;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (typeof ResizeObserver === "undefined") return;
    this.ro = new ResizeObserver(() => {
      const w = Math.round(this.getBoundingClientRect().width);
      if (w > 0 && w !== this.boxWidth) this.boxWidth = w;
    });
    this.ro.observe(this);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.ro?.disconnect();
    this.ro = null;
  }

  protected override watches(): boolean {
    return false;
  }

  private chartView() {
    const d = this.data;
    const reg = this.trend ? linearRegression(d.years, d.values) : null;
    const sd = d.errors.some((e) => e !== null);
    const series: ChartSeries[] = [{ label: this.valueLabel, times: d.times, values: d.values }];
    // Extra series exist only to widen the y range and to give the whisker and trend coordinates.
    series.push({
      label: "lower",
      times: d.times,
      values: d.values.map((v, i) =>
        sd && v !== null && d.errors[i] != null ? v - (d.errors[i] ?? 0) : null,
      ),
    });
    series.push({
      label: "upper",
      times: d.times,
      values: d.values.map((v, i) =>
        sd && v !== null && d.errors[i] != null ? v + (d.errors[i] ?? 0) : null,
      ),
    });
    const first = d.years.find((_y, i) => d.values[i] !== null);
    const last = [...d.years].reverse().find((_y, i) => d.values[d.values.length - 1 - i] !== null);
    if (reg && first !== undefined && last !== undefined) {
      series.push({
        label: "trend",
        times: [yearToIso(first), yearToIso(last)],
        values: [reg.slope * first + reg.intercept, reg.slope * last + reg.intercept],
      });
    }
    const bounds = [this.yMin, this.yMax].filter(
      (v): v is number => typeof v === "number" && !Number.isNaN(v),
    );
    const t0 = d.times[0];
    if (bounds.length && t0) series.push({ label: "bounds", times: bounds.map(() => t0), values: bounds });
    const box = chartBox(this.boxWidth);
    const chart = buildChart(series, box);
    const { width, height, margin } = box;
    const main = chart.lines[0];
    if (!main) return nothing;
    const lo = new Map((chart.lines[1]?.points ?? []).map((p) => [p.time, p.y]));
    const hi = new Map((chart.lines[2]?.points ?? []).map((p) => [p.time, p.y]));
    const trendLine = reg ? chart.lines.find((l) => l.label === "trend") : undefined;
    const unit = this.unit ? ` ${this.unit}` : "";
    const onMove = (e: PointerEvent) => {
      const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * width;
      let best: (typeof main.points)[number] | null = null;
      for (const p of main.points) if (!best || Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
      this.hover = best
        ? { x: best.x, y: best.y, text: `${best.time.slice(0, 10)}: ${best.value.toFixed(2)}${unit}` }
        : null;
    };
    return html`<figure class="chart">
      <svg
        viewBox=${`0 0 ${width} ${height}`}
        role="img"
        aria-label=${`${this.heading}. Chart of ${this.valueLabel}. The data table below has every value.`}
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
            svg`<text class="tick" x=${t.x} y=${height - margin.bottom + 16} text-anchor="middle">${t.label.slice(0, 4)}</text>`,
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
          this.axisLabel
            ? svg`<text class="tick" transform=${`translate(12 ${(height - margin.bottom + margin.top) / 2}) rotate(-90)`} text-anchor="middle">${this.axisLabel}</text>`
            : nothing
        }
        ${main.points.map((p) => {
          const a = lo.get(p.time);
          const b = hi.get(p.time);
          return a !== undefined && b !== undefined
            ? svg`<line class="whisker" x1=${p.x} x2=${p.x} y1=${a} y2=${b}></line>`
            : nothing;
        })}
        ${this.lines ? svg`<path class="line s0" d=${main.d}></path>` : nothing}
        ${main.points.map((p) => svg`<circle class="dot s0" cx=${p.x} cy=${p.y} r=${main.points.length > 120 ? 1.8 : 3}></circle>`)}
        ${trendLine ? svg`<path class="trend" d=${trendLine.d}></path>` : nothing}
        ${
          this.hover
            ? svg`<line class="guide" x1=${this.hover.x} x2=${this.hover.x} y1=${margin.top} y2=${height - margin.bottom}></line>
            <circle class="hit" cx=${this.hover.x} cy=${this.hover.y} r="5"></circle>`
            : nothing
        }
      </svg>
      <figcaption class="readout" aria-hidden="true">
        ${this.hover ? this.hover.text : "Hover the chart to read a value."}
      </figcaption>
      <ul class="legend">
        <li>
          <span class="swatch s0" aria-hidden="true"></span
          >${this.valueLabel}${sd ? " (bars: ± standard deviation)" : ""}
        </li>
        ${reg ? html`<li><span class="swatch trendsw" aria-hidden="true"></span>Trend: ${trendText(reg, this.unit)}</li>` : nothing}
        ${this.trend && !reg ? html`<li class="muted">Not enough points for a trend line.</li>` : nothing}
      </ul>
    </figure>`;
  }

  private table() {
    const d = this.data;
    const sd = d.errors.some((e) => e !== null);
    return html`<details class="table">
      <summary>Data table (${d.times.length} rows)</summary>
      <div class="scroll" tabindex="0" role="region" aria-label="Graph data table">
        <table>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">${this.valueLabel}${this.unit ? ` (${this.unit})` : ""}</th>
              ${sd ? html`<th scope="col">Standard deviation</th>` : nothing}
            </tr>
          </thead>
          <tbody>
            ${d.times.map(
              (t, i) =>
                html`<tr>
                  <th scope="row">${t.slice(0, 10)}</th>
                  <td>${d.values[i] ?? "no data"}</td>
                  ${sd ? html`<td>${d.errors[i] ?? ""}</td>` : nothing}
                </tr>`,
            )}
          </tbody>
        </table>
      </div>
    </details>`;
  }

  override render() {
    const has = this.data.values.some((v) => v !== null);
    return html`<h4>${this.heading}</h4>
      ${has ? html`${this.chartView()}${this.table()}` : html`<p class="muted" role="status">No data for this selection.</p>`}`;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      :host {
        display: block;
      }
      h4 {
        margin: 0 0 6px;
        font-size: 14px;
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
      .s0 {
        --c: light-dark(#005ea2, #4cc2ff);
      }
      .line {
        fill: none;
        stroke: var(--c);
        stroke-width: 1.6;
        stroke-linejoin: round;
      }
      .dot {
        fill: var(--c);
      }
      .whisker {
        stroke: var(--c);
        stroke-opacity: 0.5;
        stroke-width: 1;
      }
      .trend {
        fill: none;
        stroke: light-dark(#b35c00, #ffb454);
        stroke-width: 2;
        stroke-dasharray: 6 4;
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
      .swatch.trendsw {
        background: light-dark(#b35c00, #ffb454);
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
        max-block-size: 200px;
        overflow: auto;
        border: 1px solid var(--cw-border-soft);
        border-radius: 8px;
      }
      table {
        inline-size: 100%;
        border-collapse: collapse;
        font-size: 12px;
      }
      th,
      td {
        text-align: start;
        padding: 3px 8px;
        border-block-end: 1px solid var(--cw-border-soft);
      }
      thead th {
        position: sticky;
        inset-block-start: 0;
        background: var(--cw-surface-2);
      }
    `,
  ];
}

customElements.define("cw-series-chart", CwSeriesChart);
