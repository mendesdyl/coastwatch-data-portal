// Product info (ⓘ): a modal <dialog> with the sample image, facts and links, all from layer config.
// The native dialog gives the focus trap (everything else is inert), Esc to close and focus return.
// The sample image is shown without `crossOrigin`: it is only displayed, never read back.
import { LitElement, css, html, nothing } from "lit";
import type { LayerConfig } from "../../core/types";
import { formatLatest } from "../../services/latestDates";
import type { AppContext } from "../context";
import { icon } from "../icons";
import { registerLayerButton } from "../layerTools";
import { sharedStyles } from "../styles";
import { renderUnits, unitStyles } from "../tooltip";
import { infoContent } from "./infoFields";

export class CwInfoDialog extends LitElement {
  static override properties = {
    cfg: { attribute: false },
    ctx: { attribute: false },
    noImage: { state: true },
  };
  declare cfg: LayerConfig;
  declare ctx: AppContext;
  declare noImage: boolean;

  constructor() {
    super();
    this.noImage = false;
  }

  /** Open the modal after the first render. */
  async show(): Promise<void> {
    await this.updateComplete;
    const d = this.renderRoot.querySelector("dialog");
    if (d && !d.open) d.showModal();
    this.renderRoot.querySelector<HTMLElement>("[data-close]")?.focus();
  }

  private close = () => {
    this.renderRoot.querySelector("dialog")?.close();
  };

  override render() {
    const lt = this.ctx.latest.latestFor(this.cfg.id);
    const c = infoContent(this.cfg, lt ? formatLatest(lt) : undefined);
    return html`<dialog
      aria-labelledby="info-title"
      aria-describedby="info-body"
      @close=${() => this.remove()}
      @keydown=${(e: KeyboardEvent) => {
        // Esc closes the dialog only, not the drawer behind it (the app listens for Esc globally).
        if (e.key === "Escape") {
          e.stopPropagation();
          e.preventDefault();
          this.close();
        }
      }}
      @click=${(e: MouseEvent) => {
        if (e.target === e.currentTarget) this.close(); // backdrop click
      }}
    >
      <header>
        <h2 id="info-title">${c.title}</h2>
        <button
          class="icon-btn"
          data-close
          aria-label="Close product info"
          title="Close"
          @click=${this.close}
        >
          ${icon("close")}
        </button>
      </header>
      <div id="info-body" class="body">
        ${
          c.sampleImage && !this.noImage
            ? html`<img
                src=${c.sampleImage}
                alt=${`Sample image of ${c.title}`}
                loading="lazy"
                referrerpolicy="no-referrer"
                @error=${() => (this.noImage = true)}
              />`
            : nothing
        }
        ${c.description ? html`<p class="desc">${c.description}</p>` : nothing}
        ${
          c.facts.length
            ? html`<dl>
                ${c.facts.map(
                  (f) =>
                    html`<dt>${f.label}</dt>
                      <dd>
                        ${
                          f.kind === "units"
                            ? renderUnits(this.ctx.config, f.value, { hiddenName: true })
                            : f.value
                        }
                      </dd>`,
                )}
              </dl>`
            : nothing
        }
        ${c.coverageNote ? html`<p class="muted note">${c.coverageNote}</p>` : nothing}
        ${
          c.links.length
            ? html`<h3>Links</h3>
                <ul class="links">
                  ${c.links.map(
                    (l) =>
                      html`<li>
                        <a href=${l.url} target="_blank" rel="noopener noreferrer"
                          >${l.label}<span class="visually-hidden"> (opens in a new tab)</span></a
                        >
                      </li>`,
                  )}
                </ul>`
            : html`<p class="muted">No further information is available for this layer.</p>`
        }
      </div>
    </dialog>`;
  }

  static override styles = [
    sharedStyles,
    unitStyles,
    css`
      dialog {
        inline-size: min(560px, calc(100vw - 24px));
        max-block-size: calc(100dvh - 24px);
        padding: 0;
        border: 1px solid var(--cw-border);
        border-radius: 12px;
        background: var(--cw-surface-2);
        color: var(--cw-fg);
        box-shadow: var(--cw-shadow);
        overflow: auto;
      }
      dialog::backdrop {
        background: rgb(0 0 0 / 0.5);
      }
      header {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 8px 8px 16px;
        position: sticky;
        inset-block-start: 0;
        background: var(--cw-surface-2);
        border-block-end: 1px solid var(--cw-border-soft);
      }
      h2 {
        flex: 1;
        margin: 0;
        font-size: 16px;
      }
      h3 {
        margin: 12px 0 4px;
        font-size: 13px;
      }
      .body {
        padding: 12px 16px 16px;
      }
      img {
        display: block;
        max-inline-size: 100%;
        block-size: auto;
        border-radius: 8px;
        margin-block-end: 12px;
      }
      .desc {
        white-space: pre-line;
        margin: 0 0 12px;
      }
      dl {
        display: grid;
        grid-template-columns: max-content 1fr;
        gap: 4px 12px;
        margin: 0 0 8px;
      }
      dt {
        color: var(--cw-fg-muted);
      }
      dd {
        margin: 0;
        overflow-wrap: anywhere;
      }
      .note {
        font-size: 12px;
      }
      .links {
        margin: 0;
        padding-inline-start: 18px;
        display: grid;
        gap: 6px;
      }
      a {
        color: var(--cw-accent);
        overflow-wrap: anywhere;
      }
    `,
  ];
}

customElements.define("cw-info-dialog", CwInfoDialog);

/** Open the info dialog for a layer. Exposed for tests and other tools. */
export function openInfo(ctx: AppContext, cfg: LayerConfig): void {
  document.querySelector("cw-info-dialog")?.remove();
  const el = document.createElement("cw-info-dialog") as CwInfoDialog;
  el.ctx = ctx;
  el.cfg = cfg;
  document.body.append(el);
  void el.show();
}

/** Whether a layer has product info worth showing (shared by the Active Layers tool and the layer list). */
export function hasInfo(cfg: LayerConfig): boolean {
  return cfg.kind === "data" || cfg.kind === "imagery" || Boolean(cfg.info || cfg.description);
}

registerLayerButton({
  id: "info",
  label: "Product info",
  icon: "info",
  order: 20,
  applies: hasInfo,
  run: (ctx, _inst, cfg) => openInfo(ctx, cfg),
});
