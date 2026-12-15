// A generic movable, resizable, non-modal window (role="dialog"). Used by the time-series tool and the
// L1/L2 results. Size and first position come from app.json `ui.windows.<id>` (the `spec` property).
//   - Drag by the title bar (pointer events: mouse, touch, pen). Arrow keys on the title move it
//     (Shift = bigger steps); Alt + arrows resize it. Esc closes. It stays inside the viewport.
//   - The grip in the bottom-right corner resizes with the pointer, down to the spec's minimum.
//   - Clicking anywhere in the window brings it to the front. Position and size are remembered per
//     window id in sessionStorage.
//   - On phones (<= 640px wide) it is a bottom sheet of `spec.phoneHeight`; no dragging.
// Content goes in the default slot. A `close` event (cancelable) fires when the user closes it; if nothing
// calls preventDefault() the window removes itself and focus returns to `trigger`.
import { LitElement, css, html } from "lit";
import type { WindowSpec } from "../core/ui";
import { DEFAULT_WINDOW } from "../core/ui";
import { icon } from "./icons";
import {
  arrowDelta,
  clampRect,
  initialRect,
  moveBy,
  parseStoredRect,
  resizeBy,
  type Rect,
} from "./floatMath";
import { sharedStyles } from "./styles";

const PHONE_QUERY = "(max-width: 640px)";
const KEY = (id: string) => `cw.window.${id}`;
let topZ = 40;

type Gesture = { kind: "move" | "resize"; px: number; py: number; start: Rect };

export class CwFloatWindow extends LitElement {
  static override properties = {
    windowId: { attribute: "window-id" },
    heading: {},
    closeLabel: { attribute: "close-label" },
    spec: { attribute: false },
    trigger: { attribute: false },
    rect: { state: true },
    phone: { state: true },
    dragging: { state: true },
  };
  declare windowId: string;
  declare heading: string;
  declare closeLabel: string;
  declare spec: WindowSpec;
  declare trigger: HTMLElement | null;
  declare rect: Rect | null;
  declare phone: boolean;
  declare dragging: boolean;
  private gesture: Gesture | null = null;
  private mq = window.matchMedia(PHONE_QUERY);
  private uid = Math.random().toString(36).slice(2, 8);

  constructor() {
    super();
    this.windowId = "window";
    this.heading = "";
    this.closeLabel = "Close window";
    this.spec = DEFAULT_WINDOW;
    this.trigger = null;
    this.rect = null;
    this.phone = this.mq.matches;
    this.dragging = false;
  }

  static override styles = [
    sharedStyles,
    css`
      :host {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 40;
      }
      :host([hidden]) {
        display: none;
      }
      .win {
        pointer-events: auto;
        position: fixed;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        background: light-dark(#ffffff, #111820);
        color: var(--cw-fg);
        border: 1px solid var(--cw-border);
        border-radius: 12px;
        box-shadow: var(--cw-shadow);
        overflow: hidden;
        font-size: 13px;
      }
      .win.sheet {
        inset: auto 0 0 0;
        inline-size: auto;
        block-size: var(--sheet-h, 60vh);
        max-block-size: 92vh;
        border-radius: 12px 12px 0 0;
      }
      .bar {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 2px 4px 2px 12px;
        background: var(--cw-surface-2);
        border-block-end: 1px solid var(--cw-border-soft);
        cursor: grab;
        touch-action: none;
        user-select: none;
        flex: none;
      }
      .sheet .bar {
        cursor: default;
      }
      .dragging .bar {
        cursor: grabbing;
      }
      .title {
        flex: 1;
        min-inline-size: 0;
        margin: 0;
        padding: 6px 4px;
        font-size: 15px;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .content {
        flex: 1 1 auto;
        min-block-size: 0;
        overflow: auto;
        overscroll-behavior: contain;
        display: flex;
        flex-direction: column;
      }
      /* Content keeps its natural height and the window scrolls; content that should fill (an iframe) sets its own flex. */
      ::slotted(*) {
        flex: 1 0 auto;
      }
      .grip {
        position: absolute;
        inset-block-end: 0;
        inset-inline-end: 0;
        inline-size: 18px;
        block-size: 18px;
        cursor: nwse-resize;
        touch-action: none;
        background: linear-gradient(
          135deg,
          transparent 0 55%,
          var(--cw-fg-muted) 55% 60%,
          transparent 60% 72%,
          var(--cw-fg-muted) 72% 77%,
          transparent 77%
        );
      }
      .sheet .grip {
        display: none;
      }
      @media (prefers-reduced-motion: no-preference) {
        .win.sheet {
          animation: cw-sheet-in 140ms ease-out;
        }
      }
      @keyframes cw-sheet-in {
        from {
          transform: translateY(24px);
        }
      }
    `,
  ];

  override connectedCallback(): void {
    super.connectedCallback();
    this.mq.addEventListener("change", this.onMq);
    window.addEventListener("resize", this.onResize);
    this.addEventListener("pointerdown", this.raise, true);
    this.raise();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.mq.removeEventListener("change", this.onMq);
    window.removeEventListener("resize", this.onResize);
    this.removeEventListener("pointerdown", this.raise, true);
  }

  protected override willUpdate(): void {
    if (!this.rect) this.rect = this.place();
  }

  private get vp() {
    return { width: window.innerWidth, height: window.innerHeight };
  }

  private place(): Rect {
    const stored = parseStoredRect(sessionStorage.getItem(KEY(this.windowId)));
    return stored ? clampRect(stored, this.vp, this.spec) : initialRect(this.spec, this.vp);
  }

  private remember(): void {
    if (this.rect) sessionStorage.setItem(KEY(this.windowId), JSON.stringify(this.rect));
  }

  private onMq = () => {
    this.phone = this.mq.matches;
  };

  private onResize = () => {
    if (this.rect) this.rect = clampRect(this.rect, this.vp, this.spec);
  };

  /** The outermost host, so stacking order works across the windows' shadow roots. */
  private outer(): HTMLElement {
    let root = this.getRootNode();
    let el: HTMLElement = root instanceof ShadowRoot ? (root.host as HTMLElement) : this;
    for (root = el.getRootNode(); root instanceof ShadowRoot; root = el.getRootNode())
      el = root.host as HTMLElement;
    return el;
  }

  private raise = () => {
    const o = this.outer();
    if (Number(o.style.zIndex) !== topZ) o.style.zIndex = String(++topZ);
  };

  /** Move focus into the window: the first control in the content, else the title bar. */
  focusFirst(): void {
    const inner = this.querySelector<HTMLElement>(
      "input:not([disabled]), select:not([disabled]), button:not([disabled]), textarea:not([disabled])",
    );
    (inner ?? this.renderRoot.querySelector<HTMLElement>(".title"))?.focus();
  }

  /** Focus the title bar (the drag handle). */
  focusTitle(): void {
    this.renderRoot.querySelector<HTMLElement>(".title")?.focus();
  }

  close(): void {
    const t = this.trigger;
    const notHandled = this.dispatchEvent(new CustomEvent("close", { cancelable: true }));
    if (!notHandled) return;
    this.remove();
    if (t?.isConnected) t.focus();
  }

  // ---------- pointer ----------

  private begin(e: PointerEvent, kind: Gesture["kind"]) {
    if (this.phone || e.button !== 0 || !this.rect) return;
    if (kind === "move" && (e.target as HTMLElement).closest("button")) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.gesture = { kind, px: e.clientX, py: e.clientY, start: this.rect };
    this.dragging = true;
    e.preventDefault();
  }

  private onPointerMove = (e: PointerEvent) => {
    const g = this.gesture;
    if (!g) return;
    const dx = e.clientX - g.px;
    const dy = e.clientY - g.py;
    this.rect =
      g.kind === "move"
        ? moveBy(g.start, dx, dy, this.vp, this.spec)
        : resizeBy(g.start, dx, dy, this.vp, this.spec);
  };

  private onPointerUp = () => {
    if (!this.gesture) return;
    this.gesture = null;
    this.dragging = false;
    this.remember();
  };

  // ---------- keyboard ----------

  private onTitleKey(e: KeyboardEvent) {
    if (this.phone || !this.rect) return;
    const d = arrowDelta(e.key, e.shiftKey);
    if (!d) return;
    e.preventDefault();
    this.rect = e.altKey
      ? resizeBy(this.rect, d[0], d[1], this.vp, this.spec)
      : moveBy(this.rect, d[0], d[1], this.vp, this.spec);
    this.remember();
  }

  private onKey(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.stopPropagation();
    e.preventDefault();
    this.close();
  }

  override render() {
    const r = this.rect;
    const titleId = `title-${this.uid}`;
    const style = this.phone
      ? `--sheet-h:${this.spec.phoneHeight}`
      : r
        ? `left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px`
        : "";
    return html`
      <div
        class="win ${this.phone ? "sheet" : ""} ${this.dragging ? "dragging" : ""}"
        role="dialog"
        aria-labelledby=${titleId}
        data-window=${this.windowId}
        style=${style}
        @keydown=${(e: KeyboardEvent) => this.onKey(e)}
      >
        <div
          class="bar"
          @pointerdown=${(e: PointerEvent) => this.begin(e, "move")}
          @pointermove=${this.onPointerMove}
          @pointerup=${this.onPointerUp}
          @pointercancel=${this.onPointerUp}
        >
          <h3
            class="title"
            id=${titleId}
            tabindex="0"
            title=${this.heading}
            aria-describedby="hint-${this.uid}"
            @keydown=${(e: KeyboardEvent) => this.onTitleKey(e)}
          >
            ${this.heading}
          </h3>
          <span id="hint-${this.uid}" class="visually-hidden"
            >${
              this.phone
                ? "Press Escape to close."
                : "Arrow keys move the window, Shift for bigger steps, Alt with arrows resizes it. Escape closes."
            }</span
          >
          <button
            class="icon-btn"
            aria-label=${this.closeLabel}
            title="Close (Esc)"
            @click=${() => this.close()}
          >
            ${icon("close")}
          </button>
        </div>
        <div class="content"><slot></slot></div>
        <div
          class="grip"
          aria-hidden="true"
          @pointerdown=${(e: PointerEvent) => this.begin(e, "resize")}
          @pointermove=${this.onPointerMove}
          @pointerup=${this.onPointerUp}
          @pointercancel=${this.onPointerUp}
        ></div>
      </div>
    `;
  }
}

customElements.define("cw-float-window", CwFloatWindow);
