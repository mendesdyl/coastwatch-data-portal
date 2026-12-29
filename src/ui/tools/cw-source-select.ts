// "Source" on an active layer: which provider draws it, or Automatic. Shown by the layer tree row and the
// "On the map" card. A layer with one service has no choice, only the "via" badge when that applies. When
// another service than the expected one draws (a fallback, or a stand-in under Automatic), "via X" says so.
import { css, html, nothing } from "lit";
import { setProvider } from "../../core/actions";
import type { AppState } from "../../core/types";
import { sourceOptions } from "../../services/sourceChoice";
import { CwElement } from "../base";
import { layerToolsStyles, renderViaBadge } from "../layerCardTools";

export class CwSourceSelect extends CwElement {
  static override properties = { ...CwElement.properties, uid: {} };
  declare uid: string;

  protected override watches(n: AppState, p: AppState): boolean {
    return n.layers !== p.layers || n.date !== p.date || n.prefer !== p.prefer;
  }

  protected override watchesSources(): boolean {
    return true;
  }

  override render() {
    const inst = this.state.layers.find((l) => l.uid === this.uid);
    const cfg = inst && this.ctx.config.layers.get(inst.id);
    if (!inst || !cfg) return nothing;
    const date = inst.date ?? this.state.date;
    const options = sourceOptions(this.ctx.config, cfg, this.ctx.coverage.of(cfg, date), date);
    const via = renderViaBadge(this.ctx, inst, cfg);
    if (options.length < 2) return via;
    const chosen = options.some((o) => o.id === inst.provider) ? inst.provider : "";
    const name = inst.date ? `${cfg.title} (${inst.date})` : cfg.title;
    return html`<label class="source">
        <span>Source</span>
        <select
          aria-label=${`Source for ${name}`}
          @change=${(e: Event) => {
            const value = (e.target as HTMLSelectElement).value;
            this.ctx.store.update((s) => setProvider(s, inst.uid, value || null));
          }}
        >
          <option value="" ?selected=${!chosen}>Automatic</option>
          ${options.map((o) => html`<option value=${o.id} ?selected=${o.id === chosen}>${o.label}</option>`)}
        </select>
      </label>
      ${via}`;
  }

  static override styles = [
    ...CwElement.styles,
    layerToolsStyles,
    css`
      /* The label and the badge sit in the parent's flex line. */
      :host {
        display: contents;
      }
      .source {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        max-inline-size: 100%;
        min-inline-size: 0;
        margin-block-end: 4px;
        font-size: 11px;
        color: var(--cw-fg-muted);
      }
      select {
        min-inline-size: 0;
        max-inline-size: 100%;
        min-block-size: 24px;
        padding: 0 2px;
        border: 1px solid var(--cw-border);
        border-radius: 6px;
        background: var(--cw-surface);
        color: var(--cw-fg);
        font: inherit;
        font-size: 12px;
        text-overflow: ellipsis;
      }
      .via {
        margin-block-end: 4px;
      }
      @media (pointer: coarse) {
        select {
          min-block-size: 44px;
        }
      }
    `,
  ];
}

customElements.define("cw-source-select", CwSourceSelect);
