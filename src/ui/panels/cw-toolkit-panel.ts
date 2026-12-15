// Toolkit: modules from public/config/toolkit.json (the original's "Choose a toolkit" list).
//   services / info: layers to add to the map, text and links
//   links: directory links
//   points: a point layer (EPA estuaries, Cape Cod ponds) whose records have graphs. Select a record on the
//           map or from the list; the graphs come from a snapshot written by the scheduled job.
// Which module is shown and which record is selected live in tools/toolkitState.ts, so a click on the map
// can open this panel on the right module even when it is closed.
import { css, html, nothing, type TemplateResult } from "lit";
import { CwElement } from "../base";
import type { AppState, LayerConfig, ToolkitGraph, ToolkitLayerRef, ToolkitModule } from "../../core/types";
import {
  classRange,
  fillTemplate,
  graphData,
  MONTH_NAMES,
  type SeriesSnapshot,
} from "../../services/toolkit";
import { icon } from "../icons";
import { registerPanel } from "../panels";
import "../tools/cw-series-chart";
import { toolkit, type ToolkitRecord } from "../tools/toolkitState";

const ext = (href: string, text: string) =>
  html`<a href=${href} target="_blank" rel="noopener"
    >${text}<span class="visually-hidden"> (opens in a new tab)</span>${icon("external")}</a
  >`;

export class CwToolkitPanel extends CwElement {
  static override properties = {
    ...CwElement.properties,
    tick: { state: true },
    records: { state: true },
    seriesSnap: { state: true },
    graph: { state: true },
    month: { state: true },
    trend: { state: true },
  };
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
    this.tick = 0;
    this.records = [];
    this.seriesSnap = undefined;
    this.graph = "";
    this.month = 1;
    this.trend = false;
  }

  protected override watches(n: AppState, p: AppState): boolean {
    return n.layers !== p.layers;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    toolkit.setPanelVisible(true);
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
    toolkit.setPanelVisible(false);
    this.off?.();
  }

  focusFirst(): void {
    this.renderRoot.querySelector<HTMLElement>("select, button, input")?.focus();
  }

  private get modules(): ToolkitModule[] {
    return this.ctx.config.toolkit?.modules ?? [];
  }

  private get current(): ToolkitModule | undefined {
    const id = toolkit.currentModule() ?? this.modules[0]?.id;
    return this.modules.find((m) => m.id === id);
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    super.willUpdate(changed);
    const m = this.ctx && this.current;
    if (!m || m.type !== "points" || this.loadedFor === m.id) return;
    this.loadedFor = m.id;
    this.records = [];
    this.seriesSnap = undefined;
    void toolkit.records(m).then((r) => (this.records = r));
    void toolkit.series(m).then((s) => (this.seriesSnap = s));
  }

  private layerActive(id: string): boolean {
    return this.state.layers.some((l) => l.id === id);
  }

  private layerRow(ref: ToolkitLayerRef): TemplateResult | typeof nothing {
    const cfg: LayerConfig | undefined = this.ctx.config.layers.get(ref.layer);
    if (!cfg) return nothing;
    const on = this.layerActive(cfg.id);
    const note = ref.note ?? cfg.description;
    return html`<li>
      <label class="check">
        <input type="checkbox" .checked=${on} @change=${() => toolkit.toggleLayer(cfg.id)} />
        <span>${cfg.title}</span>
      </label>
      ${note ? html`<p class="note">${note}</p>` : nothing}
      ${cfg.statusNote ? html`<p class="note">${cfg.statusNote}</p>` : nothing}
    </li>`;
  }

  private layerList(refs: ToolkitLayerRef[] | undefined) {
    return refs?.length
      ? html`<ul class="plain">
          ${refs.map((r) => this.layerRow(r))}
        </ul>`
      : nothing;
  }

  private linkList(m: { links?: { name: string; url: string; description?: string }[] }) {
    return m.links?.length
      ? html`<ul class="plain links">
          ${m.links.map(
            (l) =>
              html`<li>
                ${ext(l.url, l.name)}${l.description ? html`<span class="note"> ${l.description}</span>` : nothing}
              </li>`,
          )}
        </ul>`
      : nothing;
  }

  private paragraphs(ps: string[] | undefined) {
    return ps?.map((p) => html`<p>${p}</p>`) ?? nothing;
  }

  // ----- points modules -----

  private legend(cfg: LayerConfig) {
    if (cfg.source.type !== "snapshot-points" || !cfg.source.classes) return nothing;
    const c = cfg.source.classes;
    return html`<section aria-labelledby="tk-legend">
      <h4 id="tk-legend">${c.title ?? "Legend"}</h4>
      <ul class="plain legend">
        ${c.breaks.map(
          (b) =>
            html`<li>
              <span class="dot" style=${`background:${b.color}`} aria-hidden="true"></span>
              <span>${b.label}</span>
              <span class="muted">${classRange(b, c.unit)}</span>
            </li>`,
        )}
        ${
          c.missing
            ? html`<li>
                <span class="dot" style=${`background:${c.missing.color}`} aria-hidden="true"></span
                >${c.missing.label}
              </li>`
            : nothing
        }
      </ul>
    </section>`;
  }

  private pointsView(m: ToolkitModule) {
    const cfg = m.layer ? this.ctx.config.layers.get(m.layer) : undefined;
    if (!cfg || !m.series) return nothing;
    const sel = toolkit.selection();
    const selected = sel && sel.moduleId === m.id ? this.records.find((r) => r.id === sel.id) : undefined;
    const list = [...this.records].sort((a, b) =>
      fillTemplate(m.listTemplate ?? "{id}", a).localeCompare(fillTemplate(m.listTemplate ?? "{id}", b)),
    );
    return html`
      ${this.paragraphs(m.paragraphs)}
      <ul class="plain">
        ${this.layerRow({ layer: cfg.id })}
      </ul>
      ${this.legend(cfg)}
      <section aria-labelledby="tk-pick">
        <h4 id="tk-pick">Graphs</h4>
        <label class="field"
          >Pick ${m.noun ?? "a record"} from the list, or select one on the map
          <select
            id="tk-record"
            @change=${(e: Event) => {
              const id = (e.target as HTMLSelectElement).value;
              if (id) void toolkit.select(m, id, { zoom: true, showLayer: true });
              else toolkit.clear();
            }}
          >
            <option value="">Choose…</option>
            ${list.map(
              (r) =>
                html`<option value=${r.id} ?selected=${selected?.id === r.id}>
                  ${fillTemplate(m.listTemplate ?? "{id}", r)}
                </option>`,
            )}
          </select>
        </label>
        ${
          this.records.length === 0 && this.loadedFor === m.id
            ? html`<p class="note" role="status">
                The list of ${m.noun ?? "record"}s is not available yet (the scheduled snapshot has not run).
              </p>`
            : nothing
        }
        ${selected ? this.selectedView(m, selected) : html`<p class="note">Nothing selected.</p>`}
      </section>
      ${
        m.satellite
          ? html`<section aria-labelledby="tk-sat">
              <h4 id="tk-sat">Satellite data</h4>
              ${this.paragraphs(m.satellite.paragraphs)}${this.layerList(m.satellite.layers)}
            </section>`
          : nothing
      }
      ${
        m.links?.length
          ? html`<section aria-labelledby="tk-ext">
              <h4 id="tk-ext">External data</h4>
              ${this.linkList(m)}
            </section>`
          : nothing
      }
    `;
  }

  private selectedView(m: ToolkitModule, rec: ToolkitRecord) {
    const s = m.series;
    const g0 = s?.graphs[0];
    if (!s || !g0) return nothing;
    const graphs = s.graphs;
    const g: ToolkitGraph = graphs.find((x) => x.id === this.graph) ?? g0;
    const outline = toolkit.outline();
    const outlineOn =
      outline.key === `${m.id}/${rec.id}` && (outline.state === "on" || outline.state === "loading");
    const title = fillTemplate(g.title.replace("{month}", MONTH_NAMES[this.month - 1] ?? ""), rec);
    let body: TemplateResult;
    if (this.seriesSnap === undefined) body = html`<p class="note" role="status">Loading the graph data…</p>`;
    else if (this.seriesSnap === null || !this.seriesSnap.series[rec.id])
      body = html`<p class="note" role="status">
        The graph data for this ${m.noun ?? "record"} is not available yet (the scheduled snapshot has not
        run). ${s.origin ? html`The values are in ${ext(s.origin, "the source CSV file")}.` : nothing}
      </p>`;
    else {
      const data = graphData(this.seriesSnap, rec.id, g, s, this.month);
      body = html`<cw-series-chart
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
    return html`<div class="selected" aria-live="polite">
      <h5>${fillTemplate(m.labelTemplate ?? "{id}", rec)}</h5>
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
        <button type="button" class="btn" @click=${() => toolkit.clear()}>Clear selection</button>
      </div>
      ${
        outline.state === "error" && outline.key === `${m.id}/${rec.id}`
          ? html`<p class="note" role="status">The outline could not be loaded.</p>`
          : nothing
      }
      ${body}
    </div>`;
  }

  // ----- render -----

  private body(m: ToolkitModule) {
    switch (m.type) {
      case "services":
      case "info":
        return html`${this.paragraphs(m.paragraphs)}${this.layerList(m.layers)}${this.linkList(m)}`;
      case "links":
        return html`${this.paragraphs(m.paragraphs)}${this.linkList(m)}`;
      case "points":
        return this.pointsView(m);
    }
  }

  override render() {
    const m = this.current;
    if (!m) return html`<p class="note">No toolkit modules are configured.</p>`;
    return html`<label class="field top"
        >Choose a toolkit module
        <select
          id="tk-module"
          @change=${(e: Event) => toolkit.setModule((e.target as HTMLSelectElement).value)}
        >
          ${this.modules.map((x) => html`<option value=${x.id} ?selected=${x.id === m.id}>${x.title}</option>`)}
        </select>
      </label>
      ${m.summary ? html`<p class="note">${m.summary}</p>` : nothing}
      <div class="module" data-module=${m.id}>${this.body(m)}</div>`;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      :host {
        display: block;
        padding: 8px 16px 16px;
        font-size: 14px;
        line-height: 1.45;
      }
      h4 {
        font-size: 13px;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--cw-fg-muted);
        margin: 16px 0 6px;
      }
      h5 {
        font-size: 15px;
        margin: 8px 0;
      }
      p {
        margin: 6px 0;
      }
      .note {
        color: var(--cw-fg-muted);
        font-size: 13px;
        margin: 2px 0 6px;
      }
      .field {
        display: grid;
        gap: 4px;
        margin-block: 6px;
      }
      .field select,
      .inline select {
        inline-size: 100%;
        min-inline-size: 0;
      }
      .inline {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      ul.plain {
        list-style: none;
        margin: 6px 0;
        padding: 0;
        display: grid;
        gap: 6px;
      }
      .check {
        display: flex;
        gap: 8px;
        align-items: flex-start;
        min-block-size: 32px;
        align-items: center;
      }
      .check input {
        inline-size: 18px;
        block-size: 18px;
        accent-color: var(--cw-accent);
      }
      .row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
        margin-block: 6px;
      }
      .btn[aria-pressed="true"] {
        background: var(--cw-accent-bg);
        color: var(--cw-accent);
        border-color: var(--cw-accent);
      }
      a {
        color: var(--cw-accent);
      }
      .links a,
      .module a {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-block-size: 28px;
      }
      a svg.icon {
        inline-size: 14px;
        block-size: 14px;
      }
      .legend li {
        display: flex;
        gap: 8px;
        align-items: center;
      }
      .dot {
        inline-size: 14px;
        block-size: 14px;
        border-radius: 50%;
        border: 1px solid var(--cw-border);
        flex: none;
      }
      .selected {
        margin-block-start: 8px;
        padding: 8px;
        border: 1px solid var(--cw-border-soft);
        border-radius: 8px;
      }
    `,
  ];
}

customElements.define("cw-toolkit-panel", CwToolkitPanel);
registerPanel({
  id: "toolkit",
  label: "Toolkit",
  icon: "toolkit",
  tag: "cw-toolkit-panel",
  order: 25,
  module: "toolkit",
  key: "t",
});
