// Layer description (ⓘ): a modal <dialog> with the service that draws the layer now, that service's own
// words about a replacement product, coverage, facts and links. Rows come from infoFields.ts; everything is
// from config, except the description and ERDDAP's framed table.
// The native dialog gives the focus trap (everything else is inert), Esc to close and focus return.
// The sample image is shown without `crossOrigin`: it is only displayed, never read back.
import { LitElement, css, html, nothing } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { fallbackAt } from "../../core/sourceChain";
import type { LayerConfig, LayerFallback } from "../../core/types";
import { resolveCoverageFrame } from "../../core/ui";
import { formatLatest } from "../../services/latestDates";
import { loadDescription, type ParsedDescription } from "../../services/serviceDescription";
import type { AppContext } from "../context";
import { icon } from "../icons";
import { registerLayerButton } from "../layerTools";
import { sharedStyles } from "../styles";
import { renderUnits, unitStyles } from "../tooltip";
import "./cw-erddap-frame";
import {
  coverageFacts,
  coverageFrames,
  doiPieces,
  infoContent,
  serviceRows,
  type InfoContent,
  type ServiceRef,
} from "./infoFields";

const external = (url: string, text: unknown) =>
  html`<a href=${url} target="_blank" rel="noopener noreferrer"
    >${text}<span class="visually-hidden"> (opens in a new tab)</span></a
  >`;
const serviceLink = (s: ServiceRef) => (s.url ? external(s.url, s.name) : s.name);

export class CwInfoDialog extends LitElement {
  static override properties = {
    cfg: { attribute: false },
    ctx: { attribute: false },
    uid: { attribute: false },
    about: { state: true },
    extent: { state: true },
    noImage: { state: true },
  };
  declare cfg: LayerConfig;
  declare ctx: AppContext;
  /** The layer's instance on the map; absent = the first one with this layer's id, if any. */
  declare uid: string | undefined;
  declare noImage: boolean;
  /** The service's description of the product in use: absent when it has none. */
  declare about:
    { url: string; state: "loading" | "error" } | { url: string; data: ParsedDescription } | null;
  declare extent: [number, number, number, number] | undefined;

  private unsubscribe: (() => void)[] = [];
  private abort: AbortController | null = null;

  constructor() {
    super();
    this.noImage = false;
    this.about = null;
    this.extent = undefined;
    this.uid = undefined;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const refresh = () => {
      this.loadAbout();
      this.requestUpdate();
    };
    this.unsubscribe = [
      this.ctx.active.subscribe(refresh),
      this.ctx.store.subscribe((next, prev) => {
        if (next.layers !== prev.layers) refresh();
      }),
    ];
    void this.ctx.snapshots.latest().then((s) => (this.extent = s?.layers[this.cfg.id]?.extent));
    this.loadAbout();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.unsubscribe.forEach((off) => off());
    this.abort?.abort();
    this.abort = null;
    this.about = null;
  }

  /** Chain position of the service in use; a layer that is not on the map starts with its own. */
  private index(): number {
    const layers = this.ctx.store.get().layers;
    const inst = layers.find((l) => l.uid === this.uid) ?? layers.find((l) => l.id === this.cfg.id);
    return inst ? this.ctx.active.get(inst.uid).index : 0;
  }

  private fallback(): LayerFallback | null {
    return fallbackAt(this.cfg, this.index());
  }

  private loadAbout(): void {
    const desc = this.fallback()?.description;
    if (desc?.url === this.about?.url) return;
    this.abort?.abort();
    if (!desc) {
      this.about = null;
      return;
    }
    const abort = (this.abort = new AbortController());
    this.about = { url: desc.url, state: "loading" };
    loadDescription(desc, abort.signal).then(
      (data) => {
        if (!abort.signal.aborted) this.about = { url: desc.url, data };
      },
      () => {
        if (!abort.signal.aborted) this.about = { url: desc.url, state: "error" };
      },
    );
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
    const index = this.index();
    const fallback = fallbackAt(this.cfg, index);
    const c = infoContent(this.cfg, lt ? formatLatest(lt) : undefined, fallback);
    const described = this.about && "data" in this.about ? this.about.data : undefined;
    const coverage = fallback
      ? coverageFacts(fallback, described?.coverage)
      : coverageFacts({
          ...(lt?.start ? { start: lt.start } : {}),
          ...(lt?.start ? { end: lt.latest } : {}),
          ...(this.extent ? { extent: this.extent } : {}),
        });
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
          aria-label="Close layer description"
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
        ${c.description ? html`<p class="desc">${c.description}</p>` : nothing} ${this.renderService(index)}
        ${this.renderFacts([...c.facts, ...coverage])} ${this.renderCoverage(c, coverage, Boolean(fallback))}
        ${this.renderAbout()}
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

  private renderService(index: number) {
    const s = serviceRows(this.ctx.config, this.cfg, index);
    const f = s.fallback;
    return html`<dl data-role="service">
        <dt>Displayed via</dt>
        <dd data-role="via">${serviceLink(s.via)}</dd>
        ${
          f
            ? html`<dt>Product used</dt>
                <dd>${f.url ? external(f.url, f.product) : f.product}</dd>
                ${
                  f.differs
                    ? html`<dt>How it differs</dt>
                        <dd>${f.differs}</dd>`
                    : nothing
                }`
            : nothing
        }
        ${
          s.credit
            ? html`<dt>Credit</dt>
                <dd data-role="credit">
                  ${doiPieces(s.credit).map((p) => (p.url ? external(p.url, p.text) : p.text))}
                </dd>`
            : nothing
        }
        ${
          s.licenceUrl
            ? html`<dt>Licence</dt>
                <dd>${external(s.licenceUrl, `Licence of ${s.via.name}`)}</dd>`
            : nothing
        }
      </dl>
      <p class="note" role="status">
        ${f ? `The layer's usual service (${f.usual}) could not draw this date.` : nothing}
      </p>
      ${
        s.next.length
          ? html`<details>
              <summary>If this service stops answering</summary>
              <ol>
                ${s.next.map((n) => html`<li>${serviceLink(n)}: ${n.product}</li>`)}
              </ol>
            </details>`
          : nothing
      }`;
  }

  private renderFacts(facts: InfoContent["facts"]) {
    if (!facts.length) return nothing;
    return html`<dl>
      ${facts.map(
        (f) =>
          html`<dt>${f.label}</dt>
            <dd>
              ${f.kind === "units" ? renderUnits(this.ctx.config, f.value, { hiddenName: true }) : f.value}
            </dd>`,
      )}
    </dl>`;
  }

  /** What the rows above don't say about coverage: ERDDAP's own table, else a pointer to the document. */
  private renderCoverage(c: InfoContent, rows: InfoContent["facts"], onFallback: boolean) {
    const hasArea = rows.some((r) => r.label === "Area covered");
    // The layer's own dataset says nothing about a replacement's coverage.
    if (onFallback || hasArea) return nothing;
    const frames = coverageFrames(this.ctx.config.app, this.cfg);
    if (frames) {
      const spec = resolveCoverageFrame(this.ctx.config.app);
      return html`<h3>Coverage in ERDDAP</h3>
        ${frames.frames.map(
          (f) =>
            html`<p class="caption">${f.label}</p>
              <div class="scroll">
                <cw-erddap-frame
                  style=${`min-inline-size:${spec.width}px`}
                  .ctx=${this.ctx}
                  .spec=${spec}
                  .href=${f.url}
                  .frameTitle=${`ERDDAP coverage, ${f.label}: ${c.title}`}
                ></cw-erddap-frame>
              </div>`,
        )}
        <p class="note">${external(frames.page, "Open the coverage table in ERDDAP")}</p>`;
    }
    if (!c.coverageDoc) return nothing;
    const what = rows.length ? "The area covered is" : "Temporal and geographic coverage are";
    return html`<p class="muted note">${what} listed in the coverage document linked below.</p>`;
  }

  private renderAbout() {
    const about = this.about;
    const fallback = this.fallback();
    if (!about || !fallback) return nothing;
    const service = this.ctx.config.services?.get(fallback.service);
    const name = service?.shortName ?? service?.name ?? new URL(about.url).host;
    const data = "data" in about ? about.data : undefined;
    return html`<section
      data-role="about"
      aria-busy=${!data && "state" in about && about.state === "loading"}
    >
      <h3>Description from ${name}</h3>
      ${
        data
          ? html`${data.title ? html`<p class="about-title">${data.title}</p>` : nothing}
              <div class="about">${unsafeHTML(data.html)}</div>
              ${this.renderFacts(data.facts)}
              ${
                data.links.length
                  ? html`<ul class="links">
                      ${data.links.map((l) => html`<li>${external(l.url, l.label)}</li>`)}
                    </ul>`
                  : nothing
              }`
          : html`<p class="muted" role="status">
              ${"state" in about && about.state === "loading" ? "Loading the description…" : "The description could not be loaded."}
            </p>`
      }
      <p class="note">${external(about.url, `Source of this description (${new URL(about.url).host})`)}</p>
    </section>`;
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
      details {
        margin-block-end: 8px;
      }
      summary {
        cursor: pointer;
      }
      summary:focus-visible {
        outline: 2px solid var(--cw-accent);
      }
      [role="status"]:empty {
        margin: 0;
      }
      .caption {
        margin: 6px 0 2px;
        color: var(--cw-fg-muted);
      }
      .scroll {
        overflow-x: auto;
      }
      .about {
        overflow-wrap: anywhere;
      }
      .about img {
        max-inline-size: 100%;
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

/** Open the layer description for a layer. Exposed for tests and other tools. */
export function openInfo(ctx: AppContext, cfg: LayerConfig, uid?: string): void {
  document.querySelector("cw-info-dialog")?.remove();
  const el = document.createElement("cw-info-dialog") as CwInfoDialog;
  el.ctx = ctx;
  el.cfg = cfg;
  el.uid = uid;
  document.body.append(el);
  void el.show();
}

/** Whether a layer has a description worth showing (shared by the Active Layers tool and the layer list). */
export function hasInfo(cfg: LayerConfig): boolean {
  return cfg.kind === "data" || cfg.kind === "imagery" || Boolean(cfg.info || cfg.description);
}

registerLayerButton({
  id: "info",
  label: "Layer description",
  icon: "info",
  order: 20,
  applies: hasInfo,
  run: (ctx, inst, cfg) => openInfo(ctx, cfg, inst.uid),
});
