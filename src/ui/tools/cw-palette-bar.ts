// Horizontal colour bar with min / max / tick labels, shown under an active layer in the Layers panel.
// Drawn from config (palettes.json stops, the layer's style, the instance's style edits): no image,
// so the text is ours, readable in both themes, and follows the style editor live. Layers without a
// `style` (imagery, KML, features) render nothing.
import { html, css, nothing } from "lit";
import { CwElement } from "../base";
import type { AppState, LayerConfig, LayerInstance } from "../../core/types";
import { effectiveStyle } from "../../map/sources/threddsParams";
import { buildPaletteBar, type PaletteBarModel } from "./paletteBar";

export class CwPaletteBar extends CwElement {
  static override properties = { ...CwElement.properties, layerId: { attribute: false } };
  declare layerId: string;

  protected override watches(n: AppState, p: AppState): boolean {
    return n.layers !== p.layers;
  }

  /** The Layers panel lists layers that follow the app date; study layers pinned to a date are separate. */
  private instance(): LayerInstance | undefined {
    return this.state.layers.find((l) => l.id === this.layerId && !l.date);
  }

  private model(): PaletteBarModel | null {
    const { config } = this.ctx;
    if (config.app.ui?.layerListPalette === false) return null;
    const cfg: LayerConfig | undefined = config.layers.get(this.layerId);
    const inst = this.instance();
    if (!cfg?.style || !inst) return null;
    const st = effectiveStyle(cfg, inst);
    const bands = cfg.source.type === "thredds-wms" ? Number(cfg.source.params?.["NUMCOLORBANDS"]) : NaN;
    return buildPaletteBar({
      palette: config.palettes.find((p) => p.id === st.palette),
      range: st.range,
      scale: st.scale,
      units: cfg.style.units,
      bands: Number.isFinite(bands) ? bands : undefined,
    });
  }

  override render() {
    const m = this.model();
    this.hidden = m === null;
    if (!m) return nothing;
    return html`<div class="wrap">
      <div class="bar" role="img" aria-label=${m.ariaLabel} style=${`background-image:${m.gradient}`}></div>
      <div class="labels" aria-hidden="true">
        <span class="end min">${m.minLabel}</span>
        ${m.ticks.map((t) => html`<span class="tick" style=${`inset-inline-start:${(t.pos * 100).toFixed(2)}%`}>${t.label}</span>`)}
        <span class="end max">${m.maxLabel}</span>
      </div>
      ${m.units ? html`<div class="units" aria-hidden="true">${m.units}</div>` : nothing}
    </div>`;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      :host {
        display: block;
        min-inline-size: 0;
      }
      :host([hidden]) {
        display: none;
      }
      .wrap {
        padding: 2px 8px 6px 24px;
      }
      .bar {
        block-size: 14px;
        border: 1px solid var(--cw-border);
        border-radius: 3px;
        box-sizing: border-box;
        forced-color-adjust: none;
      }
      .labels {
        position: relative;
        block-size: 16px;
        margin-block-start: 2px;
        font-size: 11px;
        line-height: 16px;
        color: var(--cw-fg-muted);
        font-variant-numeric: tabular-nums;
      }
      .labels span {
        position: absolute;
        inset-block-start: 0;
        white-space: nowrap;
      }
      .labels .min {
        inset-inline-start: 0;
      }
      .labels .max {
        inset-inline-end: 0;
      }
      .labels .tick {
        transform: translateX(-50%);
      }
      .labels .tick::before {
        content: "";
        position: absolute;
        inset-block-start: -4px;
        inset-inline-start: 50%;
        block-size: 3px;
        border-inline-start: 1px solid var(--cw-fg-muted);
      }
      .units {
        font-size: 11px;
        line-height: 14px;
        color: var(--cw-fg-muted);
        text-align: end;
      }
    `,
  ];
}

customElements.define("cw-palette-bar", CwPaletteBar);
