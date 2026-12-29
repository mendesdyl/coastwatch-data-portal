// K / °C / °F switch: which unit temperatures are shown in, everywhere (ctx.temps). Shared by the point popup
// and the palette editor; `native` is the layer's own unit, pressed until the user has chosen one
// (null: the layers on show differ, so none is).
import { css, html } from "lit";
import { TEMP_UNITS, type TempUnit } from "../../core/temperature";
import { CwElement } from "../base";

const LABELS: Record<TempUnit, [short: string, name: string]> = {
  K: ["K", "kelvin"],
  C: ["°C", "degrees Celsius"],
  F: ["°F", "degrees Fahrenheit"],
};

export class CwTempUnit extends CwElement {
  static override properties = { ...CwElement.properties, native: {} };
  declare native: TempUnit | null;

  constructor() {
    super();
    this.native = "K";
  }

  protected override watches(): boolean {
    return false;
  }

  protected override watchesTemps(): boolean {
    return true;
  }

  override render() {
    const now = this.ctx.temps.get() ?? this.native;
    return html`<div role="group" aria-label="Temperature unit">
      ${TEMP_UNITS.map((u) => {
        const [short, name] = LABELS[u];
        return html`<button
          type="button"
          data-unit=${u}
          aria-pressed=${u === now}
          title=${`Show temperatures in ${name}`}
          @click=${() => this.ctx.temps.set(u)}
        >
          ${short}<span class="visually-hidden"> (${name})</span>
        </button>`;
      })}
    </div>`;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      :host {
        display: inline-block;
      }
      div {
        display: inline-flex;
        border: 1px solid var(--cw-border);
        border-radius: 8px;
        overflow: hidden;
      }
      button {
        min-inline-size: 34px;
        min-block-size: 28px;
        padding: 0 8px;
        font-size: 12px;
        cursor: pointer;
      }
      button + button {
        border-inline-start: 1px solid var(--cw-border);
      }
      button:hover {
        background: var(--cw-hover);
      }
      button[aria-pressed="true"] {
        background: var(--cw-accent);
        color: var(--cw-on-accent);
        font-weight: 600;
      }
      button:focus-visible {
        outline-offset: -3px;
      }
      @media (pointer: coarse), (max-width: 640px) {
        button {
          min-inline-size: 44px;
          min-block-size: 44px;
        }
      }
    `,
  ];
}

customElements.define("cw-temp-unit", CwTempUnit);
