// App shell: icon rail, slide-out drawer, date bar, legend, cursor readout and status.
// The map itself lives outside this element (#map), so OpenLayers' CSS works in the light DOM.
import { html, css, nothing } from "lit";
import { CwElement } from "./base";
import { icon } from "./icons";
import { listPanels, type PanelDef } from "./panels";
import { resolveUi } from "../core/ui";
import "./cw-datebar";
import "./cw-legend";
import "./cw-readout";
import "./cw-status";

export class CwApp extends CwElement {
  static override properties = { ...CwElement.properties, open: { state: true }, fullMap: { state: true } };
  declare open: string | null;
  declare fullMap: boolean;
  private panelEls = new Map<string, HTMLElement & { ctx?: unknown }>();
  private initialised = false;
  /** Panel that was open when Full map was entered; restored by Show panels. */
  private restoreOpen: string | null = null;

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

  // Open app.json ui.defaultPanel once the context arrives. Focus is left where it is.
  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    super.willUpdate(changed);
    if (this.initialised || !this.ctx) return;
    this.initialised = true;
    const id = resolveUi(this.ctx.config.app).defaultPanel;
    // On phones the drawer covers the whole map, so it stays closed until asked for.
    const phone = window.matchMedia?.("(max-width: 640px)").matches ?? false;
    if (id && !phone && listPanels(this.ctx.config.app.modules).some((p) => p.id === id)) this.open = id;
  }

  /** Open a panel by id (or close with null). Focus moves into the drawer. */
  async openPanel(id: string | null, toggle = true): Promise<void> {
    const prev = this.open;
    this.open = toggle && this.open === id ? null : id;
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
      void this.openPanel(panel.id, false); // a shortcut for the open panel just moves focus into it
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
            data-action="full-map"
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
          ? html`<button class="btn restore" aria-label="Show panels" @click=${() => this.setFull(false)}>
              ${icon("fullscreen")} Show panels
            </button>`
          : nothing
      }
      <cw-status class=${current && !this.fullMap ? "beside-drawer" : ""} .ctx=${this.ctx}></cw-status>
      <cw-readout class="bl" .ctx=${this.ctx} ?hidden=${this.fullMap}></cw-readout>
      <div class="bottombar" ?hidden=${this.fullMap}>
        <cw-datebar .ctx=${this.ctx}></cw-datebar>
        <cw-legend .ctx=${this.ctx}></cw-legend>
      </div>
    `;
  }

  private async setFull(on: boolean) {
    if (on) this.restoreOpen = this.open;
    this.fullMap = on;
    this.open = on ? null : this.restoreOpen;
    document.body.classList.toggle("full-map", on);
    await this.updateComplete;
    // Keep keyboard focus on the control that replaced the one just used.
    this.renderRoot.querySelector<HTMLElement>(on ? ".restore" : '[data-action="full-map"]')?.focus();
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
      .bottombar > *,
      cw-readout,
      .restore {
        pointer-events: auto;
      }
      cw-status {
        --cw-status-start: calc(var(--cw-rail-w) + 8px);
      }
      cw-status.beside-drawer {
        --cw-status-start: calc(
          var(--cw-rail-w) + 8px + min(320px, calc(100vw - var(--cw-rail-w) - 16px)) + 8px
        );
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
        /* Floating panel: height fits its content, capped to leave the bottom-left stack
           (readout + scale lines) free. The body scrolls. */
        inset-block-start: 8px;
        inset-inline-start: calc(var(--cw-rail-w) + 8px);
        inline-size: min(320px, calc(100vw - var(--cw-rail-w) - 16px));
        max-block-size: calc(100% - 16px - var(--cw-bl-h));
        background: var(--cw-surface);
        border: 1px solid var(--cw-border);
        border-radius: 12px;
        overflow: hidden;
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
        flex: 1 1 auto;
        min-block-size: 0;
        overflow: auto;
        overscroll-behavior: contain;
      }
      /* Not ".bottom": that class also names the rail's lower button group. */
      .bottombar {
        position: absolute;
        /* Clear of the bottom-left stack (readout + scale lines). */
        inset-inline: calc(var(--cw-rail-w) + var(--cw-bl-w) + 8px) 0;
        inset-block-end: 0;
        display: flex;
        align-items: flex-end;
        gap: 8px;
        padding: 8px;
      }
      cw-readout {
        position: absolute;
        inset-block-end: 8px;
        inset-inline-start: calc(var(--cw-rail-w) + 8px);
        inline-size: var(--cw-bl-w);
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
          inset: 0 0 0 var(--cw-rail-w);
          inline-size: auto;
          max-block-size: none;
          border-radius: 0;
          border-block: 0;
          border-inline-end: 0;
          z-index: 2;
        }
        .bottombar {
          inset-inline-start: var(--cw-rail-w);
          flex-wrap: wrap;
        }
        cw-readout {
          display: none;
        }
        /* The drawer covers the map on phones; messages sit over it, beside the rail. */
        cw-status.beside-drawer {
          --cw-status-start: calc(var(--cw-rail-w) + 8px);
          z-index: 3;
        }
      }
    `,
  ];
}

customElements.define("cw-app", CwApp);
