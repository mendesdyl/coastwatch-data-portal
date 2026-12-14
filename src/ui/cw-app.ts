// App shell: icon rail, slide-out drawer, date bar, legend, cursor readout and status.
// The map itself lives outside this element (#map), so OpenLayers' CSS works in the light DOM.
import { html, css, nothing } from "lit";
import { CwElement } from "./base";
import { icon } from "./icons";
import { listPanels, type PanelDef } from "./panels";
import "./cw-datebar";
import "./cw-legend";
import "./cw-readout";
import "./cw-status";

export class CwApp extends CwElement {
  static override properties = { ...CwElement.properties, open: { state: true }, fullMap: { state: true } };
  declare open: string | null;
  declare fullMap: boolean;
  private panelEls = new Map<string, HTMLElement & { ctx?: unknown }>();

  constructor() {
    super();
    this.open = null;
    this.fullMap = false;
  }

  // The shell only re-renders on its own state; children subscribe themselves.
  protected override watches(): boolean {
    return false;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener("keydown", this.onKey);
    this.addEventListener("cw-open-panel", this.onOpenPanel as EventListener);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener("keydown", this.onKey);
    this.removeEventListener("cw-open-panel", this.onOpenPanel as EventListener);
  }

  /** Open a panel by id (or close with null). Focus moves into the drawer. */
  async openPanel(id: string | null): Promise<void> {
    const prev = this.open;
    this.open = this.open === id ? null : id;
    await this.updateComplete;
    if (this.open) {
      const el = this.panelEls.get(this.open) as (HTMLElement & { focusFirst?: () => void }) | undefined;
      if (el?.focusFirst) el.focusFirst();
      else this.renderRoot.querySelector<HTMLElement>("#drawer-title")?.focus();
    } else if (prev) {
      this.renderRoot.querySelector<HTMLElement>(`[data-panel="${prev}"]`)?.focus();
    }
  }

  private onOpenPanel = (e: CustomEvent<{ id: string }>) => void this.openPanel(e.detail.id);

  private onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.composedPath()[0] as HTMLElement | undefined;
    const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (e.key === "Escape" && this.open) {
      e.preventDefault();
      void this.openPanel(null);
      return;
    }
    if (typing) return;
    const panel = listPanels(this.ctx.config.app.modules).find((p) => p.key === e.key);
    if (panel) {
      e.preventDefault();
      void this.openPanel(panel.id);
    }
  };

  private panelEl(p: PanelDef): HTMLElement {
    let el = this.panelEls.get(p.id);
    if (!el) {
      el = document.createElement(p.tag);
      this.panelEls.set(p.id, el);
    }
    el.ctx = this.ctx;
    return el;
  }

  private railButton(p: PanelDef) {
    const expanded = this.open === p.id;
    return html`<button
      class="icon-btn rail-btn"
      data-panel=${p.id}
      aria-label=${p.label}
      aria-expanded=${expanded}
      aria-controls="drawer"
      title=${p.key ? `${p.label} (${p.key})` : p.label}
      @click=${() => this.openPanel(p.id)}
    >
      ${icon(p.icon)}
    </button>`;
  }

  override render() {
    const panels = listPanels(this.ctx.config.app.modules);
    const current = panels.find((p) => p.id === this.open);
    const app = this.ctx.config.app;
    return html`
      <nav class="rail" aria-label="Tools" ?hidden=${this.fullMap}>
        <div class="brand" title=${app.title}>
          <span aria-hidden="true">CW</span><span class="visually-hidden">${app.title}</span>
        </div>
        <div class="rail-group">
          ${panels.filter((p) => p.placement !== "bottom").map((p) => this.railButton(p))}
        </div>
        <div class="rail-group bottom">
          ${panels.filter((p) => p.placement === "bottom").map((p) => this.railButton(p))}
          <button
            class="icon-btn"
            aria-label="Full map"
            title="Full map (hide panels)"
            @click=${() => this.setFull(true)}
          >
            ${icon("fullscreen")}
          </button>
        </div>
      </nav>
      <section
        id="drawer"
        class="drawer"
        role="region"
        aria-labelledby="drawer-title"
        ?hidden=${!current || this.fullMap}
      >
        ${
          current
            ? html`<header>
                  <h2 id="drawer-title" tabindex="-1">${current.label}</h2>
                  <button
                    class="icon-btn"
                    aria-label="Close panel"
                    title="Close (Esc)"
                    @click=${() => this.openPanel(null)}
                  >
                    ${icon("close")}
                  </button>
                </header>
                <div class="drawer-body">${this.panelEl(current)}</div>`
            : nothing
        }
      </section>
      ${
        this.fullMap
          ? html`<button class="btn restore" @click=${() => this.setFull(false)}>
              ${icon("fullscreen")} Show panels
            </button>`
          : nothing
      }
      <cw-status .ctx=${this.ctx}></cw-status>
      <div class="bottom" ?hidden=${this.fullMap}>
        <cw-readout .ctx=${this.ctx}></cw-readout>
        <cw-datebar .ctx=${this.ctx}></cw-datebar>
        <cw-legend .ctx=${this.ctx}></cw-legend>
      </div>
    `;
  }

  private setFull(on: boolean) {
    this.fullMap = on;
    if (on) this.open = null;
    document.body.classList.toggle("full-map", on);
  }

  static override styles = [
    ...CwElement.styles,
    css`
      :host {
        position: fixed;
        inset: 0;
        pointer-events: none;
        display: block;
        z-index: 10;
      }
      [hidden] {
        display: none !important;
      }
      .rail,
      .drawer,
      .bottom > *,
      .restore,
      cw-status {
        pointer-events: auto;
      }
      .rail {
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        inline-size: var(--cw-rail-w);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        padding-block: 8px;
        background: var(--cw-surface);
        border-inline-end: 1px solid var(--cw-border);
      }
      .brand {
        font-weight: 700;
        font-size: 13px;
        letter-spacing: 0.05em;
        color: var(--cw-accent);
        block-size: 36px;
        display: grid;
        place-items: center;
        margin-block-end: 8px;
      }
      .rail-group {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .rail-group.bottom {
        margin-block-start: auto;
      }
      .drawer {
        position: absolute;
        inset-block: 0 var(--cw-bottom-h);
        inset-inline-start: var(--cw-rail-w);
        inline-size: min(380px, calc(100vw - var(--cw-rail-w)));
        background: var(--cw-surface);
        border-inline-end: 1px solid var(--cw-border);
        display: flex;
        flex-direction: column;
        box-shadow: var(--cw-shadow);
        animation: slide 120ms ease-out;
      }
      @keyframes slide {
        from {
          transform: translateX(-12px);
          opacity: 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .drawer {
          animation: none;
        }
      }
      .drawer header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 8px 8px 8px 16px;
        border-block-end: 1px solid var(--cw-border);
      }
      h2 {
        font-size: 15px;
        margin: 0;
        font-weight: 600;
      }
      .drawer-body {
        flex: 1;
        overflow: auto;
        overscroll-behavior: contain;
      }
      .bottom {
        position: absolute;
        inset-inline: var(--cw-rail-w) 0;
        inset-block-end: 0;
        display: flex;
        align-items: flex-end;
        gap: 8px;
        padding: 8px;
      }
      cw-readout {
        flex: 0 0 auto;
      }
      cw-datebar {
        flex: 1 1 auto;
        display: flex;
        justify-content: center;
        min-inline-size: 0;
      }
      cw-legend {
        flex: 0 1 auto;
      }
      .restore {
        position: absolute;
        inset-block-start: 8px;
        inset-inline-start: 8px;
        background: var(--cw-surface);
      }
      @media (max-width: 640px) {
        .drawer {
          inset-block-end: 0;
          inline-size: calc(100vw - var(--cw-rail-w));
          z-index: 2;
        }
        .bottom {
          flex-wrap: wrap;
        }
        cw-readout {
          display: none;
        }
      }
    `,
  ];
}

customElements.define("cw-app", CwApp);
