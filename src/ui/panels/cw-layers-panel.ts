// Layer catalogue: search box over a collapsible tree built from layertree.json.
import { html, css, nothing, type TemplateResult } from "lit";
import { CwElement } from "../base";
import type { AppState, LayerConfig, LayerTreeNode } from "../../core/types";
import { toggleLayer } from "../../core/actions";
import { ancestorsOf } from "../../core/layerTree";
import { groupTitles, searchLayers } from "../../core/search";
import { formatRange, layerRange, rangeLabel } from "../../core/layerRange";
import type { LatestSnapshot } from "../../services/snapshots";
import { checkAvailability, hasAvailabilityCheck } from "../../services/availability";
import { icon } from "../icons";
import { registerPanel } from "../panels";
import { hasInfo, openInfo } from "../tools/infoDialog";
import "../tools/cw-palette-bar";
import "./cw-active-section";

export class CwLayersPanel extends CwElement {
  static override properties = {
    ...CwElement.properties,
    query: { state: true },
    unavailable: { state: true },
    latest: { state: true },
  };
  declare query: string;
  /** layer id → reason, from runtime availability checks (e.g. a missing snapshot). */
  declare unavailable: Map<string, string>;
  /** Snapshot of each layer's latest (and, when known, first) date; feeds the range tag of ended layers. */
  declare latest: LatestSnapshot["layers"] | null;
  private groups: Map<string, string[]> | null = null;
  private checked = false;
  /** Tree nodes opened for the layers active when the panel first rendered; fixed for this instance. */
  private autoOpen: Set<string> | null = null;
  private revealed = false;

  constructor() {
    super();
    this.query = "";
    this.unavailable = new Map();
    this.latest = null;
  }

  /** Ask each family that can know (snapshots) whether its layers can be shown right now. */
  protected override updated(): void {
    this.reveal();
    if (this.checked || !this.ctx) return;
    this.checked = true;
    const { config, snapshots } = this.ctx;
    const env = { app: config.app, snapshots };
    void this.ctx.snapshots.latest().then((l) => {
      if (l?.layers) this.latest = l.layers;
    });
    const todo = [...config.layers.values()].filter(
      (l) => l.status !== "unavailable" && hasAvailabilityCheck(l),
    );
    void Promise.all(todo.map(async (l) => [l.id, await checkAvailability(l, env)] as const)).then((rs) => {
      const next = new Map<string, string>();
      for (const [id, reason] of rs) if (reason) next.set(id, reason);
      if (next.size) this.unavailable = next;
    });
  }

  /** Once, after the first render: scroll the selected (else newest) active layer's row into view. */
  private reveal(): void {
    if (this.revealed || !this.ctx) return;
    this.revealed = true;
    const tree = this.renderRoot.querySelector(".tree");
    if (!tree) return;
    const inList = new Set<string>();
    for (const el of tree.querySelectorAll<HTMLInputElement>("input[type=checkbox]")) {
      if (el.checked) inList.add(el.id.replace(/^chk-/, ""));
    }
    const pinnable = this.state.layers.filter((l) => !l.date && inList.has(l.id));
    const target = pinnable.find((l) => l.uid === this.state.selected) ?? pinnable.at(-1);
    if (!target) return;
    const row = this.renderRoot
      .querySelector<HTMLElement>(`#${CSS.escape(`chk-${target.id}`)}`)
      ?.closest("li");
    if (!row) return;
    const bar = row.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>("cw-palette-bar");
    void (bar?.updateComplete ?? Promise.resolve()).then(() =>
      requestAnimationFrame(() => row.scrollIntoView({ block: "nearest" })),
    );
  }

  protected override watches(n: AppState, p: AppState): boolean {
    return n.layers !== p.layers;
  }

  focusFirst(): void {
    // On touch screens focusing the search box pops up the keyboard over the list: leave focus on
    // the button that opened the panel there.
    if (window.matchMedia?.("(pointer: coarse)").matches) return;
    this.renderRoot.querySelector<HTMLInputElement>("input[type=search]")?.focus();
  }

  private active(): Set<string> {
    return new Set(this.state.layers.filter((l) => !l.date).map((l) => l.id));
  }

  private row(cfg: LayerConfig, on: boolean): TemplateResult {
    const id = `chk-${cfg.id}`;
    const reason = this.unavailable.get(cfg.id);
    const disabled = cfg.status === "unavailable" || (reason !== undefined && !on);
    return html`<li class="row">
      <label class="pick" title=${reason ?? cfg.statusNote ?? cfg.title}>
        <input
          type="checkbox"
          id=${id}
          aria-labelledby=${`${id}-name`}
          .checked=${on}
          ?disabled=${disabled}
          @change=${() => this.ctx.store.update((s) => toggleLayer(s, (i) => this.ctx.config.layers.get(i), cfg.id))}
        />
        <span class="main">
          <span class="name" id=${`${id}-name`}>${cfg.title}</span>
          ${cfg.status === "ended" ? this.rangeTag(cfg) : nothing}
        </span>
      </label>
      ${
        reason
          ? html`<span class="badge unavailable" title=${reason}>unavailable</span>`
          : cfg.status !== "active" && cfg.status !== "ended"
            ? html`<span class=${`badge ${cfg.status}`} title=${cfg.statusNote ?? ""}>${cfg.status}</span>`
            : nothing
      }
      ${
        hasInfo(cfg)
          ? html`<button
              type="button"
              class="icon-btn info"
              aria-label=${`About ${cfg.title}`}
              title=${`About ${cfg.title}`}
              @click=${(e: Event) => {
                e.stopPropagation();
                openInfo(this.ctx, cfg);
              }}
            >
              ${icon("info")}
            </button>`
          : nothing
      }
      ${on ? html`<cw-palette-bar .ctx=${this.ctx} .layerId=${cfg.id}></cw-palette-bar>` : nothing}
    </li>`;
  }

  /** "2012-01-02 – 2026-11-20" under the name of an ended layer; the screen reader hears that it ended. */
  private rangeTag(cfg: LayerConfig): TemplateResult {
    const r = layerRange(cfg, this.latest?.[cfg.id]);
    return html`<span class="range"
      ><span aria-hidden="true">${formatRange(r)}</span
      ><span class="visually-hidden">${rangeLabel(r)}</span></span
    >`;
  }

  private node(n: LayerTreeNode, active: Set<string>, depth: number): TemplateResult {
    const count = countActive(n, active);
    return html`<details ?open=${n.open || this.autoOpen?.has(n.id) || false} class=${`depth-${depth}`}>
      <summary>
        <span>${n.title}</span>
        ${count ? html`<span class="count" aria-label=${`${count} active`}>${count}</span>` : nothing}
      </summary>
      ${n.children?.length ? n.children.map((c) => this.node(c, active, depth + 1)) : nothing}
      ${
        n.layers?.length
          ? html`<ul>
              ${n.layers.map((lid) => {
                const cfg = this.ctx.config.layers.get(lid);
                return cfg ? this.row(cfg, active.has(lid)) : nothing;
              })}
            </ul>`
          : nothing
      }
    </details>`;
  }

  override render() {
    const { config } = this.ctx;
    const active = this.active();
    this.autoOpen ??= ancestorsOf(config.tree, active);
    this.groups ??= groupTitles(config.tree);
    const results = this.query.trim() ? searchLayers(config.layers.values(), this.query, this.groups) : null;
    return html`
      <div class="search">
        ${icon("search")}
        <label class="visually-hidden" for="q">Search layers</label>
        <input
          id="q"
          type="search"
          placeholder="Search ${config.layers.size} layers"
          .value=${this.query}
          @input=${(e: Event) => (this.query = (e.target as HTMLInputElement).value)}
        />
      </div>
      ${
        results
          ? html`<p class="muted hint" role="status">
                ${results.length} result${results.length === 1 ? "" : "s"}
              </p>
              <ul class="results">
                ${results.map((l) => this.row(l, active.has(l.id)))}
              </ul>`
          : config.tree.length
            ? html`<div class="tree">${config.tree.map((n) => this.node(n, active, 0))}</div>`
            : html`<p class="muted hint">No layers configured.</p>`
      }
      <cw-active-section .ctx=${this.ctx}></cw-active-section>
    `;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      :host {
        display: block;
        padding-block-end: 16px;
      }
      .search {
        position: sticky;
        inset-block-start: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 12px;
        background: var(--cw-surface);
        border-block-end: 1px solid var(--cw-border);
        z-index: 1;
      }
      .search svg {
        color: var(--cw-fg-muted);
      }
      .search input {
        flex: 1;
      }
      .hint {
        padding: 4px 16px;
        margin: 0;
        font-size: 12px;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0 8px 4px 16px;
      }
      .results {
        padding-inline-start: 8px;
      }
      details {
        border-block-end: 1px solid var(--cw-border-soft);
      }
      details details {
        border: 0;
        margin-inline-start: 12px;
      }
      summary {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 16px;
        cursor: pointer;
        font-weight: 600;
        font-size: 14px;
        list-style: none;
      }
      summary::-webkit-details-marker {
        display: none;
      }
      summary::before {
        content: "";
        inline-size: 6px;
        block-size: 6px;
        border: solid var(--cw-fg-muted);
        border-width: 0 2px 2px 0;
        transform: rotate(-45deg);
        transition: transform 100ms;
      }
      details[open] > summary::before {
        transform: rotate(45deg);
      }
      summary:hover {
        background: var(--cw-hover);
      }
      .count {
        margin-inline-start: auto;
        min-inline-size: 20px;
        padding: 0 6px;
        border-radius: 999px;
        background: var(--cw-accent);
        color: var(--cw-on-accent);
        font-size: 11px;
        text-align: center;
      }
      .row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto auto;
        align-items: center;
        column-gap: 8px;
        padding: 0 4px;
        border-radius: 6px;
        font-size: 13px;
        /* keep the row clear of the sticky search bar when scrolled into view */
        scroll-margin-block-start: 56px;
        scroll-margin-block-end: 8px;
      }
      .row .pick {
        grid-column: 1;
      }
      .row .badge {
        grid-column: 2;
      }
      /* The info button always takes the last column of the first line, badge or not. */
      .row .info {
        grid-column: 3;
      }
      /* The colour bar takes a full-width line of its own below; a hidden one leaves no gap. */
      .row cw-palette-bar {
        grid-column: 1 / -1;
      }
      .row:hover {
        background: var(--cw-hover);
      }
      .row input {
        accent-color: var(--cw-accent);
        inline-size: 16px;
        block-size: 16px;
        flex: none;
      }
      .row .main {
        flex: 1 1 auto;
        min-inline-size: 0;
        display: flex;
        flex-direction: column;
      }
      /* The label wraps the checkbox and the name, so the whole of it (not just the text) is the
         click target; the info button and the colour bar are separate controls beside it. */
      .row .pick {
        min-inline-size: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        align-self: stretch;
        padding-block: 4px;
        cursor: pointer;
        line-height: 1.3;
        overflow-wrap: anywhere;
      }
      .row .range {
        font-size: 11px;
        line-height: 1.3;
        color: var(--cw-fg-muted);
        font-variant-numeric: tabular-nums;
      }
      .row .info {
        inline-size: 24px;
        block-size: 24px;
        flex: none;
      }
      .row .info svg.icon {
        inline-size: 16px;
        block-size: 16px;
      }
      @media (pointer: coarse), (max-width: 640px) {
        .row {
          min-block-size: 44px;
        }
        .row input {
          inline-size: 20px;
          block-size: 20px;
        }
        .row .info {
          inline-size: 42px;
          block-size: 42px;
        }
        .row .info svg.icon {
          inline-size: 20px;
          block-size: 20px;
        }
      }
      .row input:disabled ~ .main {
        color: var(--cw-fg-muted);
      }
      .row .pick:has(input:disabled) {
        cursor: default;
      }
    `,
  ];
}

function countActive(n: LayerTreeNode, active: Set<string>): number {
  return (
    (n.layers ?? []).filter((id) => active.has(id)).length +
    (n.children ?? []).reduce((a, c) => a + countActive(c, active), 0)
  );
}

customElements.define("cw-layers-panel", CwLayersPanel);
registerPanel({ id: "layers", label: "Layers", icon: "layers", tag: "cw-layers-panel", order: 10, key: "l" });
