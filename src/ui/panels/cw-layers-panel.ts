// Layer catalogue: search box over a collapsible tree built from layertree.json.
import { html, css, nothing, type TemplateResult } from "lit";
import { CwElement } from "../base";
import type { AppState, LayerConfig, LayerTreeNode } from "../../core/types";
import { toggleLayer } from "../../core/actions";
import { groupTitles, searchLayers } from "../../core/search";
import { checkAvailability, hasAvailabilityCheck } from "../../services/availability";
import { icon } from "../icons";
import { registerPanel } from "../panels";
import { hasInfo, openInfo } from "../tools/infoDialog";
import "../tools/cw-palette-bar";

export class CwLayersPanel extends CwElement {
  static override properties = {
    ...CwElement.properties,
    query: { state: true },
    unavailable: { state: true },
  };
  declare query: string;
  /** layer id → reason, from runtime availability checks (e.g. a missing snapshot). */
  declare unavailable: Map<string, string>;
  private groups: Map<string, string[]> | null = null;
  private checked = false;

  constructor() {
    super();
    this.query = "";
    this.unavailable = new Map();
  }

  /** Ask each family that can know (snapshots) whether its layers can be shown right now. */
  protected override updated(): void {
    if (this.checked || !this.ctx) return;
    this.checked = true;
    const { config, snapshots } = this.ctx;
    const env = { app: config.app, snapshots };
    const todo = [...config.layers.values()].filter(
      (l) => l.status !== "unavailable" && hasAvailabilityCheck(l),
    );
    void Promise.all(todo.map(async (l) => [l.id, await checkAvailability(l, env)] as const)).then((rs) => {
      const next = new Map<string, string>();
      for (const [id, reason] of rs) if (reason) next.set(id, reason);
      if (next.size) this.unavailable = next;
    });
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
      <input
        type="checkbox"
        id=${id}
        .checked=${on}
        ?disabled=${disabled}
        @change=${() => this.ctx.store.update((s) => toggleLayer(s, (i) => this.ctx.config.layers.get(i), cfg.id))}
      />
      <label for=${id} title=${reason ?? cfg.statusNote ?? cfg.title}>${cfg.title}</label>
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
      ${
        reason
          ? html`<span class="badge unavailable" title=${reason}>unavailable</span>`
          : cfg.status !== "active"
            ? html`<span class=${`badge ${cfg.status}`} title=${cfg.statusNote ?? ""}>${cfg.status}</span>`
            : nothing
      }
      ${on ? html`<cw-palette-bar .ctx=${this.ctx} .layerId=${cfg.id}></cw-palette-bar>` : nothing}
    </li>`;
  }

  private node(n: LayerTreeNode, active: Set<string>, depth: number): TemplateResult {
    const count = countActive(n, active);
    return html`<details ?open=${n.open ?? false} class=${`depth-${depth}`}>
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
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 4px;
        border-radius: 6px;
        font-size: 13px;
      }
      /* An active row wraps so its colour bar gets a line of its own; the name keeps room for the
         checkbox, the info button and a badge on the first line. */
      .row:has(cw-palette-bar:not([hidden])) {
        flex-wrap: wrap;
      }
      .row:has(cw-palette-bar:not([hidden])) label {
        min-inline-size: 0;
        max-inline-size: calc(100% - 64px);
      }
      .row cw-palette-bar {
        flex: 1 0 100%;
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
      .row label {
        flex: 0 1 auto;
        cursor: pointer;
        line-height: 1.3;
      }
      .row .info {
        inline-size: 24px;
        block-size: 24px;
        flex: none;
        margin-inline-end: auto;
      }
      .row .info svg.icon {
        inline-size: 16px;
        block-size: 16px;
      }
      @media (pointer: coarse), (max-width: 640px) {
        .row .info {
          inline-size: 42px;
          block-size: 42px;
        }
        .row .info svg.icon {
          inline-size: 20px;
          block-size: 20px;
        }
      }
      .row input:disabled + label {
        color: var(--cw-fg-muted);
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
