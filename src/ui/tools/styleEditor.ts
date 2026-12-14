// Layer Tools: palette, data range and (Kelvin) temperature readout for layers with a `style`.
// Every change goes through updateLayer, so it lands in the URL (p, r, s fields).
import { css, html, nothing, type TemplateResult } from "lit";
import { updateLayer } from "../../core/actions";
import type { LayerConfig, LayerInstance } from "../../core/types";
import { effectiveStyle } from "../../map/sources/threddsParams";
import type { AppContext } from "../context";
import { registerLayerEditor } from "../layerTools";
import {
  SLIDER_STEPS,
  checkManualRange,
  kelvinRange,
  paletteChoices,
  rangeFromThumbs,
  resetPatch,
  sliderBounds,
  valueToPosition,
} from "./styleLogic";

/** Styles for the editor; included by the active panel's stylesheet list. */
export const styleEditorStyles = css`
  .style-editor {
    display: grid;
    gap: 8px;
    padding: 6px 8px 8px;
    font-size: 12px;
    border-block-start: 1px solid var(--cw-border);
    margin-block-start: 4px;
  }
  .style-editor h3 {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
  }
  .palettes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
    gap: 4px;
  }
  .palette-btn {
    display: grid;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--cw-border);
    border-radius: 6px;
    text-align: start;
    font-size: 11px;
  }
  .palette-btn[aria-pressed="true"] {
    border-color: var(--cw-accent);
    background: var(--cw-accent-bg);
  }
  .palette-btn .swatch {
    block-size: 10px;
    border-radius: 3px;
  }
  .thumbs {
    display: grid;
    gap: 2px;
  }
  .thumbs label {
    display: flex;
    justify-content: space-between;
  }
  .thumbs input[type="range"] {
    inline-size: 100%;
  }
  .manual {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 6px;
  }
  .manual label {
    display: grid;
    gap: 2px;
  }
  .manual input {
    inline-size: 9ch;
    padding: 4px 6px;
    background: var(--cw-surface);
    border: 1px solid var(--cw-border);
    border-radius: 6px;
  }
  .conv {
    margin: 0;
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0 8px;
  }
  .conv dt {
    color: var(--cw-fg-muted);
  }
  .conv dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  .err {
    color: var(--cw-error, #b3261e);
    margin: 0;
  }
`;

const fmt = (n: number) => String(Number(n.toPrecision(6)));

function commitRange(ctx: AppContext, uid: string, range: [number, number]): void {
  ctx.store.update((s) => updateLayer(s, uid, { range }));
}

registerLayerEditor({
  id: "style",
  order: 10,
  applies: (cfg: LayerConfig) => Boolean(cfg.style) && cfg.source.type === "thredds-wms",
  render(ctx: AppContext, inst: LayerInstance, cfg: LayerConfig): TemplateResult {
    const st = effectiveStyle(cfg, inst);
    const units = cfg.style?.units;
    const b = sliderBounds(cfg, st.range);
    const uid = inst.uid;
    const choices = paletteChoices(ctx.config.palettes, st.palette);
    const k = kelvinRange(st.range, units);
    const minPos = valueToPosition(st.range[0], b, st.scale);
    const maxPos = valueToPosition(st.range[1], b, st.scale);

    /** Update the numeric fields live while a thumb moves; commit on release. */
    const onThumbInput = (which: "min" | "max") => (e: Event) => {
      const el = e.target as HTMLInputElement;
      const root = el.closest(".style-editor");
      const other = Number(
        root?.querySelector<HTMLInputElement>(`[data-thumb="${which === "min" ? "max" : "min"}"]`)?.value,
      );
      const r = rangeFromThumbs(which, Number(el.value), other, b, st.scale);
      const lo = root?.querySelector<HTMLInputElement>('[data-field="min"]');
      const hi = root?.querySelector<HTMLInputElement>('[data-field="max"]');
      if (lo) lo.value = fmt(r[0]);
      if (hi) hi.value = fmt(r[1]);
    };
    const onThumbChange = (which: "min" | "max") => (e: Event) => {
      const el = e.target as HTMLInputElement;
      const root = el.closest(".style-editor");
      const other = Number(
        root?.querySelector<HTMLInputElement>(`[data-thumb="${which === "min" ? "max" : "min"}"]`)?.value,
      );
      commitRange(ctx, uid, rangeFromThumbs(which, Number(el.value), other, b, st.scale));
    };
    const onSet = (e: Event) => {
      const root = (e.currentTarget as HTMLElement).closest(".style-editor");
      const lo = root?.querySelector<HTMLInputElement>('[data-field="min"]');
      const hi = root?.querySelector<HTMLInputElement>('[data-field="max"]');
      const err = root?.querySelector<HTMLElement>(".err");
      const res = checkManualRange(lo?.value ?? "", hi?.value ?? "", st.scale);
      if (err) err.textContent = res.ok ? "" : res.error;
      if (res.ok) commitRange(ctx, uid, res.range);
    };
    const onEnter = (e: KeyboardEvent) => {
      if (e.key === "Enter") onSet(e);
    };

    return html`<section class="style-editor" aria-label=${`Layer tools: ${cfg.title}`}>
      <h3 id=${`pal-${uid}`}>Palette</h3>
      <div class="palettes" role="group" aria-labelledby=${`pal-${uid}`}>
        ${choices.map(
          (p) =>
            html`<button
              class="palette-btn"
              aria-pressed=${p.id === st.palette}
              @click=${() => ctx.store.update((s) => updateLayer(s, uid, { palette: p.id }))}
            >
              <span
                class="swatch"
                aria-hidden="true"
                style=${`background:linear-gradient(90deg,${p.swatch.join(",")})`}
              ></span>
              <span>${p.title}</span>
            </button>`,
        )}
      </div>
      <h3 id=${`rng-${uid}`}>Data range${units ? html` <span class="muted">(${units})</span>` : nothing}</h3>
      <div class="thumbs" role="group" aria-labelledby=${`rng-${uid}`}>
        <label>
          <span>Minimum${st.scale === "log" ? " (log)" : ""}</span>
          <input
            type="range"
            data-thumb="min"
            min="0"
            max=${SLIDER_STEPS}
            .value=${String(minPos)}
            aria-valuetext=${fmt(st.range[0])}
            @input=${onThumbInput("min")}
            @change=${onThumbChange("min")}
          />
        </label>
        <label>
          <span>Maximum${st.scale === "log" ? " (log)" : ""}</span>
          <input
            type="range"
            data-thumb="max"
            min="0"
            max=${SLIDER_STEPS}
            .value=${String(maxPos)}
            aria-valuetext=${fmt(st.range[1])}
            @input=${onThumbInput("max")}
            @change=${onThumbChange("max")}
          />
        </label>
      </div>
      <div class="manual">
        <label
          >Min
          <input data-field="min" inputmode="decimal" .value=${fmt(st.range[0])} @keydown=${onEnter} />
        </label>
        <label
          >Max
          <input data-field="max" inputmode="decimal" .value=${fmt(st.range[1])} @keydown=${onEnter} />
        </label>
        <button class="btn" @click=${onSet}>Set</button>
        <button class="btn" @click=${() => ctx.store.update((s) => updateLayer(s, uid, resetPatch()))}>
          Reset style
        </button>
      </div>
      <p class="err" role="alert"></p>
      ${
        k
          ? html`<dl class="conv" aria-label="Range in other temperature units">
              <dt>Celsius</dt>
              <dd>${k.c}</dd>
              <dt>Fahrenheit</dt>
              <dd>${k.f}</dd>
            </dl>`
          : nothing
      }
    </section>`;
  },
});
