// Active (study) layers: draw order (top first), visibility, opacity, reorder, remove, and any
// tools/editors registered in layerTools.ts.
import { html, css, nothing } from "lit";
import { CwElement } from "../base";
import type { AppState, LayerInstance } from "../../core/types";
import { clearLayers, moveLayer, removeLayers, selectLayer, updateLayer } from "../../core/actions";
import { formatLatest } from "../../services/latestDates";
import { icon } from "../icons";
import { registerPanel } from "../panels";
import { layerButtons, layerEditors } from "../layerTools";
import { styleEditorStyles } from "../tools/styleEditor";
import { startDrag } from "../tools/dragReorder";
import "../tools/studyLayer";
import "../tools/infoDialog";
import "../tools/cw-userdata-active";

export class CwActivePanel extends CwElement {
  protected override watches(n: AppState, p: AppState): boolean {
    return n.layers !== p.layers || n.selected !== p.selected;
  }

  private update_(uid: string, patch: Partial<LayerInstance>) {
    this.ctx.store.update((s) => updateLayer(s, uid, patch));
  }

  /** Move within draw order; the list shows top-first, so "up" means a higher index. */
  private move(uid: string, delta: number, focus: string = `[data-move="${delta > 0 ? "up" : "down"}"]`) {
    const i = this.state.layers.findIndex((l) => l.uid === uid);
    this.ctx.store.update((s) => moveLayer(s, uid, i + delta));
    void this.updateComplete.then(() =>
      this.renderRoot.querySelector<HTMLElement>(`[data-uid="${uid}"] ${focus}`)?.focus(),
    );
  }

  /** Alt+ArrowUp/Down moves the layer (the list is top-first, so Up = higher in draw order). */
  private onReorderKey(e: KeyboardEvent, uid: string, focus: string) {
    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    this.move(uid, e.key === "ArrowUp" ? 1 : -1, focus);
  }

  private onDragStart(e: PointerEvent, uid: string, displayIndex: number) {
    const list = this.renderRoot.querySelector<HTMLElement>("ol");
    if (!list) return;
    const n = this.state.layers.length;
    startDrag(e, list, displayIndex, (to) => {
      // `to` is a top-first display index; the state is bottom-first.
      this.ctx.store.update((s) => moveLayer(s, uid, n - 1 - to));
    });
  }

  override render() {
    const s = this.state;
    const n = s.layers.length;
    if (!n)
      return html`<p class="empty muted">
          No active layers. Open <button class="link" @click=${this.openLayers}>Layers</button> to add some.
        </p>
        <cw-userdata-active .ctx=${this.ctx}></cw-userdata-active>`;
    const list = s.layers.map((l, i) => ({ inst: l, index: i })).reverse();
    return html`
      <div class="toolbar">
        <span class="muted">${n} layer${n === 1 ? "" : "s"}, top first</span>
        <button class="btn" @click=${() => this.ctx.store.update(clearLayers)}>Remove all</button>
      </div>
      <ol>
        ${list.map(({ inst, index }, displayIndex) => {
          const cfg = this.ctx.config.layers.get(inst.id);
          if (!cfg) return nothing;
          const sel = inst.uid === s.selected;
          const titleId = `t-${inst.uid}`;
          const lt = this.ctx.latest.latestFor(inst.id);
          return html`<li data-uid=${inst.uid} class=${sel ? "sel" : ""} aria-labelledby=${titleId}>
            <div class="head">
              <button
                class="icon-btn handle"
                data-handle
                aria-label=${`Reorder ${cfg.title}`}
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                title="Drag to reorder, or press Alt+Up / Alt+Down"
                @pointerdown=${(e: PointerEvent) => this.onDragStart(e, inst.uid, displayIndex)}
                @keydown=${(e: KeyboardEvent) => this.onReorderKey(e, inst.uid, "[data-handle]")}
              >
                ${icon("drag")}
              </button>
              <button
                class="icon-btn"
                aria-label=${inst.visible ? `Hide ${cfg.title}` : `Show ${cfg.title}`}
                aria-pressed=${!inst.visible}
                @click=${() => this.update_(inst.uid, { visible: !inst.visible })}
              >
                ${icon(inst.visible ? "visible" : "hidden")}
              </button>
              <button
                class="title"
                id=${titleId}
                aria-pressed=${sel}
                @click=${() => this.ctx.store.update((st) => selectLayer(st, inst.uid))}
                @keydown=${(e: KeyboardEvent) => this.onReorderKey(e, inst.uid, ".title")}
              >
                ${cfg.title} ${inst.date ? html`<span class="badge">${inst.date}</span>` : nothing}
              </button>
              <button
                class="icon-btn"
                data-move="up"
                aria-label=${`Move ${cfg.title} up`}
                ?disabled=${index === n - 1}
                @click=${() => this.move(inst.uid, 1)}
              >
                ${icon("up")}
              </button>
              <button
                class="icon-btn"
                data-move="down"
                aria-label=${`Move ${cfg.title} down`}
                ?disabled=${index === 0}
                @click=${() => this.move(inst.uid, -1)}
              >
                ${icon("down")}
              </button>
              <button
                class="icon-btn"
                aria-label=${`Remove ${cfg.title}`}
                @click=${() => this.ctx.store.update((st) => removeLayers(st, [inst.uid]))}
              >
                ${icon("delete")}
              </button>
            </div>
            ${lt ? html`<div class="latest muted">Latest: ${formatLatest(lt)}</div>` : nothing}
            <div class="opacity">
              <label for=${`op-${inst.uid}`}>Opacity</label>
              <input
                id=${`op-${inst.uid}`}
                type="range"
                min="0"
                max="100"
                .value=${String(Math.round(inst.opacity * 100))}
                @input=${(e: Event) => this.update_(inst.uid, { opacity: Number((e.target as HTMLInputElement).value) / 100 })}
              />
              <output for=${`op-${inst.uid}`}>${Math.round(inst.opacity * 100)}%</output>
            </div>
            ${
              layerButtons(cfg).length
                ? html`<div class="tools">
                    ${layerButtons(cfg).map(
                      (b) =>
                        html`<button
                          class="icon-btn"
                          aria-label=${`${b.label}: ${cfg.title}`}
                          title=${b.label}
                          @click=${(e: Event) => b.run(this.ctx, inst, cfg, e.currentTarget as HTMLElement)}
                        >
                          ${icon(b.icon)}
                        </button>`,
                    )}
                  </div>`
                : nothing
            }
            ${sel ? layerEditors(cfg).map((ed) => ed.render(this.ctx, inst, cfg)) : nothing}
          </li>`;
        })}
      </ol>
      <cw-userdata-active .ctx=${this.ctx}></cw-userdata-active>
    `;
  }

  private openLayers() {
    this.dispatchEvent(
      new CustomEvent("cw-open-panel", { detail: { id: "layers" }, bubbles: true, composed: true }),
    );
  }

  static override styles = [
    ...CwElement.styles,
    styleEditorStyles,
    css`
      :host {
        display: block;
      }
      .empty {
        padding: 16px;
      }
      .link {
        color: var(--cw-accent);
        text-decoration: underline;
      }
      .toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 8px 12px 8px 16px;
        font-size: 12px;
      }
      ol {
        list-style: none;
        margin: 0;
        padding: 0 8px 16px;
        display: grid;
        gap: 6px;
      }
      li {
        border: 1px solid var(--cw-border);
        border-radius: 10px;
        padding: 4px;
        background: var(--cw-surface-2);
      }
      li[data-dragging] {
        opacity: 0.5;
      }
      li[data-drop="before"] {
        box-shadow: 0 -3px 0 var(--cw-accent);
      }
      li[data-drop="after"] {
        box-shadow: 0 3px 0 var(--cw-accent);
      }
      .handle {
        touch-action: none;
        cursor: grab;
      }
      @media (max-width: 640px) {
        .head .icon-btn {
          inline-size: 36px;
          block-size: 36px;
        }
      }
      li.sel {
        border-color: var(--cw-accent);
      }
      .head {
        display: flex;
        align-items: center;
      }
      .title {
        flex: 1;
        text-align: start;
        font-size: 13px;
        padding: 4px;
        line-height: 1.3;
      }
      .head .icon-btn {
        inline-size: 30px;
        block-size: 30px;
      }
      .latest {
        padding: 0 12px 2px;
        font-size: 12px;
      }
      .opacity {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 8px;
        font-size: 12px;
      }
      .opacity input {
        flex: 1;
      }
      output {
        inline-size: 4ch;
        text-align: end;
        font-variant-numeric: tabular-nums;
      }
      .tools {
        display: flex;
        flex-wrap: wrap;
        gap: 2px;
        padding: 2px 4px 0;
      }
    `,
  ];
}

customElements.define("cw-active-panel", CwActivePanel);
registerPanel({
  id: "active",
  label: "Active layers",
  icon: "layers",
  tag: "cw-active-panel",
  order: 20,
  key: "a",
  count: { mode: "icon", get: (s) => s.layers.length },
});
