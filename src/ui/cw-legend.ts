// Compact legend chips for active layers (top of the draw order first). The selected layer's chip
// expands to show its colour bar.
import { html, css, nothing } from "lit";
import { CwElement } from "./base";
import type { AppState } from "../core/types";
import { removeLayers, selectLayer } from "../core/actions";
import { legendCaption, legendUrl } from "../services/legend";
import { icon } from "./icons";

export class CwLegend extends CwElement {
  static override properties = {
    ...CwElement.properties,
    collapsed: { state: true },
    closed: { state: true },
  };
  declare collapsed: boolean;
  declare closed: boolean;

  constructor() {
    super();
    this.closed = false;
    this.collapsed = window.matchMedia?.("(max-width: 640px)").matches ?? false;
  }

  protected override watches(n: AppState, p: AppState): boolean {
    return n.layers !== p.layers || n.selected !== p.selected || n.date !== p.date || n.time !== p.time;
  }

  override render() {
    const s = this.state;
    const layers = [...s.layers].reverse();
    if (!layers.length) return nothing;
    if (this.closed)
      return html`<button class="toggle btn" aria-expanded="false" @click=${() => (this.closed = false)}>
        Legend
      </button>`;
    return html`<section class="legend" aria-label="Legend">
      <div class="bar">
        <button
          class="toggle btn"
          aria-expanded=${!this.collapsed}
          @click=${() => (this.collapsed = !this.collapsed)}
        >
          Legend (${layers.length})
        </button>
        <button
          class="icon-btn small close"
          aria-label="Close legend"
          title="Close legend"
          @click=${() => (this.closed = true)}
        >
          ${icon("close")}
        </button>
      </div>
      ${
        this.collapsed
          ? nothing
          : html`<ul>
              ${layers.map((inst) => {
                const cfg = this.ctx.config.layers.get(inst.id);
                if (!cfg) return nothing;
                const sel = inst.uid === s.selected;
                const url = sel ? legendUrl(cfg, inst, s) : null;
                const file = sel ? legendCaption(cfg, inst, s) : null;
                const units = cfg.style?.units;
                return html`<li class=${sel ? "sel" : ""}>
                  <div class="chip">
                    <button
                      class="name"
                      aria-pressed=${sel}
                      title=${cfg.title}
                      @click=${() => this.ctx.store.update((st) => selectLayer(st, inst.uid))}
                    >
                      <span class="dot" aria-hidden="true" ?data-hidden=${!inst.visible}></span>
                      <span class="label">${cfg.shortTitle ?? cfg.title}</span>
                      ${inst.date ? html`<span class="badge">${inst.date}</span>` : nothing}
                    </button>
                    <button
                      class="icon-btn small"
                      aria-label=${`Remove ${cfg.title} from map`}
                      title="Remove this layer from the map"
                      @click=${() => this.ctx.store.update((st) => removeLayers(st, [inst.uid]))}
                    >
                      ${icon("close")}
                    </button>
                  </div>
                  ${
                    url
                      ? html`<figure>
                          <img
                            src=${url}
                            alt=${`Colour scale for ${cfg.title}${units ? ` in ${units}` : ""}`}
                            loading="lazy"
                          />
                          ${units ? html`<figcaption class="muted">${units}</figcaption>` : nothing}
                          ${file ? html`<figcaption class="muted file">${file}</figcaption>` : nothing}
                        </figure>`
                      : nothing
                  }
                </li>`;
              })}
            </ul>`
      }
    </section>`;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      .legend {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 4px;
        max-block-size: 50vh;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 4px;
        overflow: auto;
        justify-items: end;
      }
      li {
        background: var(--cw-surface);
        border: 1px solid var(--cw-border);
        border-radius: 10px;
        max-inline-size: 320px;
      }
      li.sel {
        border-color: var(--cw-accent);
      }
      .chip {
        display: flex;
        align-items: center;
      }
      .name {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 4px 4px 4px 10px;
        font-size: 12px;
        min-inline-size: 0;
      }
      .label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-inline-size: 220px;
      }
      .dot {
        inline-size: 8px;
        block-size: 8px;
        border-radius: 50%;
        background: var(--cw-accent);
        flex: none;
      }
      .dot[data-hidden] {
        background: var(--cw-fg-muted);
      }
      .icon-btn.small {
        inline-size: 28px;
        block-size: 28px;
      }
      figure {
        margin: 0;
        padding: 0 10px 8px;
      }
      img {
        display: block;
        max-inline-size: 100%;
        max-block-size: 260px;
        background: #fff;
        border-radius: 4px;
      }
      figcaption {
        font-size: 11px;
      }
      figcaption.file {
        overflow-wrap: anywhere;
      }
      .bar {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .close {
        background: var(--cw-surface);
        border: 1px solid var(--cw-border);
      }
      .toggle {
        font-size: 12px;
        padding: 4px 10px;
        background: var(--cw-surface);
      }
    `,
  ];
}

customElements.define("cw-legend", CwLegend);
