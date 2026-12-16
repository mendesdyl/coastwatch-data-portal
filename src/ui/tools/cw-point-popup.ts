// Point values on click. Click the map (or press Enter on the focused map for the map centre) and a small
// popup lists every visible gridded layer's value at that point with its units, plus lat/lon.
//   - With the relay (app.json relay.url): WMS GetFeatureInfo through relayFetch gives the value.
//   - Without it: THREDDS sends no CORS headers, so the popup gives the lat/lon and, per layer, an
//     "Open value in ERDDAP" link for that point and date.
// NOAA's ERDDAP copy can lag the map; when snapshots/erddap.json (read on the first click) says ERDDAP has no
// data for the date yet, the row says how far ERDDAP goes and links that newest date instead of a 404.
// Esc or the close button closes it and gives focus back to the map. On phones it is a bottom sheet.
import { css, html, nothing } from "lit";
import { CwElement } from "../base";
import { shortDateLabel } from "../../core/dates";
import { isFrameHost } from "../../core/config";
import { resolvePointFrame } from "../../core/ui";
import type { AppState, IsoDate, LayerConfig, LonLat } from "../../core/types";
import { pointQuery, type PointQuery } from "../../map/pointQuery";
import { featureInfoUrl, formatValue, isGridded, parseFeatureInfo, valueDate } from "../../map/pointValue";
import { relayBase, relayFetch } from "../../services/relay";
import { formatCoord } from "../../services/dataAccess";
import { within } from "../../services/snapshots";
import { pointErddapLag, pointErddapUrl } from "../../services/timeseries";
import "./cw-erddap-frame";
import { icon } from "../icons";
import { renderUnits, unitStyles } from "../tooltip";

type Row = {
  uid: string;
  title: string;
  date: string;
  units: string;
  link: string | null;
  /** ERDDAP's `.xhtml` table for the frame under the row; set only when the row shows one. */
  frameSrc?: string;
  /** ERDDAP's newest date when it has no data for `date` yet; `link` is then for this date. */
  newest?: IsoDate;
  state: "loading" | "value" | "nodata" | "error" | "link" | "none";
  text?: string;
};

/** How long the first click waits for snapshots/erddap.json before it shows the plain links. */
const ERDDAP_WAIT_MS = 1500;

/** Hemisphere-suffixed coordinates, e.g. "36.5°N, 70.1234°W". */
export function coordLabel(lon: number, lat: number): string {
  return `${formatCoord(Math.abs(lat))}°${lat < 0 ? "S" : "N"}, ${formatCoord(Math.abs(lon))}°${lon < 0 ? "W" : "E"}`;
}

export class CwPointPopup extends CwElement {
  static override properties = {
    ...CwElement.properties,
    point: { state: true },
    rows: { state: true },
    pos: { state: true },
  };
  declare point: LonLat | null;
  declare rows: Row[];
  declare pos: { x: number; y: number } | null;

  constructor() {
    super();
    this.point = null;
    this.rows = [];
    this.pos = null;
  }

  // The popup reads state only when it opens; later date or layer changes are not followed.
  protected override watches(): boolean {
    return false;
  }

  private q: PointQuery | null = null;
  private off: (() => void) | null = null;
  private abort: AbortController | null = null;
  private onMove = () => this.place();

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    if (this.ctx && !this.q) {
      this.q = pointQuery(this.ctx.map);
      this.off = this.q.onPoint((e) => void this.open(e.lonLat));
      this.ctx.map.map.on("postrender", this.onMove);
    }
    if (changed.has("point") || changed.has("pos")) this.place();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.off?.();
    this.ctx?.map.map.un("postrender", this.onMove);
    this.abort?.abort();
    document.removeEventListener("keydown", this.onKey, true);
    this.q = null;
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !this.point) return;
    e.stopPropagation();
    e.preventDefault();
    this.close(true);
  };

  close(refocus: boolean): void {
    this.abort?.abort();
    this.point = null;
    this.rows = [];
    this.q?.setMarker("value", null);
    document.removeEventListener("keydown", this.onKey, true);
    if (refocus) this.ctx.map.map.getTargetElement()?.focus();
  }

  /** Query `lonLat`: build one row per visible gridded layer, then fill values in when a relay is set. */
  async open(lonLat: LonLat): Promise<void> {
    const { config, store } = this.ctx;
    const state = store.get();
    const layers = [...state.layers].reverse().flatMap((inst) => {
      const cfg = config.layers.get(inst.id);
      return inst.visible && cfg && isGridded(cfg) ? [{ inst, cfg }] : [];
    });
    if (layers.length === 0) {
      if (this.point) this.close(false);
      return;
    }
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    const relay = relayBase(config.app) !== null;
    const [lon, lat] = lonLat;
    // Fetched once, on the first click; without it (missing, slow) the links stay as they are.
    const erddap = (await within(this.ctx.snapshots.erddap(), ERDDAP_WAIT_MS, null))?.datasets;
    if (abort.signal.aborted) return;
    const maxFrames = resolvePointFrame(config.app).maxFrames;
    let frames = 0;
    this.rows = layers.map(({ inst, cfg }) => {
      const date = valueDate(inst, state);
      const newest = pointErddapLag(cfg, date, erddap) ?? undefined;
      const link = pointErddapUrl(cfg, newest ?? date, lon, lat);
      // No relay: show ERDDAP's table itself when the host may be framed and ERDDAP has the date.
      const frameSrc =
        !relay && !newest && link && frames < maxFrames && isFrameHost(config.app, link)
          ? pointErddapUrl(cfg, date, lon, lat, "xhtml")
          : null;
      if (frameSrc) frames++;
      return {
        uid: inst.uid,
        title: cfg.shortTitle ?? cfg.title,
        date,
        units: cfg.style?.units ?? "",
        link,
        ...(frameSrc ? { frameSrc } : {}),
        ...(newest ? { newest } : {}),
        state: relay ? "loading" : "link",
      } satisfies Row;
    });
    this.point = lonLat;
    this.q?.setMarker("value", lonLat);
    document.addEventListener("keydown", this.onKey, true);
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLElement>(".popup")?.focus();
    if (!relay) return;
    await Promise.all(
      layers.map(async ({ inst, cfg }) => {
        const patch = await this.fetchValue(cfg, inst, state, lon, lat, abort.signal);
        if (abort.signal.aborted) return;
        this.rows = this.rows.map((r) => (r.uid === inst.uid ? { ...r, ...patch } : r));
      }),
    );
  }

  private async fetchValue(
    cfg: LayerConfig,
    inst: { date?: string },
    state: AppState,
    lon: number,
    lat: number,
    signal: AbortSignal,
  ): Promise<Partial<Row>> {
    if (!isGridded(cfg)) return { state: "none" };
    const url = featureInfoUrl(cfg, inst, state, lon, lat);
    if (!url) return { state: "none" };
    try {
      const res = await relayFetch(this.ctx.config.app, url, { signal });
      if (!res) return { state: "link" };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const info = parseFeatureInfo(await res.text());
      if (info.value === null) return { state: "nodata" };
      return {
        state: "value",
        text: info.vector
          ? `${formatValue(info.value)} (x ${formatValue(info.vector.x)}, y ${formatValue(info.vector.y)})`
          : formatValue(info.value),
      };
    } catch (e) {
      if (signal.aborted) return {};
      return { state: "error", text: e instanceof Error ? e.message : "request failed" };
    }
  }

  /** Wide screens: beside the point, kept inside the window. Phones use the CSS bottom sheet. */
  private place(): void {
    const box = this.renderRoot.querySelector<HTMLElement>(".popup");
    if (!box || !this.point) return;
    const px = this.q?.screenPoint(this.point);
    if (!px) return;
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    const x = Math.max(8, Math.min(px[0] + 14, window.innerWidth - w - 8));
    const y = Math.max(8, Math.min(px[1] - h / 2, window.innerHeight - h - 8));
    this.style.setProperty("--x", `${x}px`);
    this.style.setProperty("--y", `${y}px`);
  }

  private rowView(r: Row) {
    const when = html`<span class="muted">${r.date}</span>`;
    let body;
    switch (r.state) {
      case "loading":
        body = html`<span class="muted">Loading…</span>`;
        break;
      case "value":
        body = html`<strong class="value">${r.text}</strong
          >${r.units ? html` ${renderUnits(this.ctx.config, r.units, { hiddenName: true })}` : nothing}`;
        break;
      case "nodata":
        body = html`<span class="muted">No data at this point</span>`;
        break;
      case "error":
        body = html`<span class="err">Could not read the value (${r.text})</span>`;
        break;
      case "link":
        body = r.frameSrc
          ? nothing
          : html`<span class="muted"
              >${
                r.newest
                  ? "NOAA's server can't share values with this site."
                  : "NOAA's server can't share values with this site; open the value in ERDDAP."
              }</span
            >`;
        break;
      default:
        body = html`<span class="muted">No value available</span>`;
    }
    const newest = r.newest ? shortDateLabel(r.newest, r.date) : null;
    const linkText = newest ? `Open ${newest} value in ERDDAP` : "Open value in ERDDAP";
    return html`<li data-uid=${r.uid}>
      <div class="name">${r.title} ${when}</div>
      ${r.frameSrc ? nothing : html`<div class="val">${body}</div>`}
      ${
        r.frameSrc && r.link
          ? html`<cw-erddap-frame
              .ctx=${this.ctx}
              .src=${r.frameSrc}
              .href=${r.link}
              .label=${`${r.title}, ${r.date}`}
            ></cw-erddap-frame>`
          : nothing
      }
      ${newest ? html`<div class="lag muted">ERDDAP has this product up to ${newest}.</div>` : nothing}
      ${
        r.link
          ? html`<a
              class="link"
              href=${r.link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label=${`${linkText}: ${r.title}`}
              >${linkText} ${icon("external")}</a
            >`
          : nothing
      }
    </li>`;
  }

  override render() {
    if (!this.point) return nothing;
    const [lon, lat] = this.point;
    const label = coordLabel(lon, lat);
    const pf = resolvePointFrame(this.ctx.config.app);
    const wide = this.rows.some((r) => r.frameSrc);
    return html`<div
      class="popup"
      style=${wide ? `--popup-w:${pf.popupWidth}px` : nothing}
      role="dialog"
      aria-labelledby="pp-title"
      tabindex="-1"
      data-lat=${formatCoord(lat)}
      data-lon=${formatCoord(lon)}
    >
      <header>
        <h2 id="pp-title">Values at <span class="coords">${label}</span></h2>
        <button
          class="icon-btn"
          aria-label="Close point values"
          title="Close (Esc)"
          @click=${() => this.close(true)}
        >
          ${icon("close")}
        </button>
      </header>
      <ul aria-live="polite">
        ${this.rows.map((r) => this.rowView(r))}
      </ul>
    </div>`;
  }

  static override styles = [
    ...CwElement.styles,
    unitStyles,
    css`
      :host {
        position: fixed;
        inset: 0;
        z-index: 30;
        pointer-events: none;
      }
      .popup {
        pointer-events: auto;
        position: fixed;
        inset-inline-start: var(--x, 8px);
        inset-block-start: var(--y, 8px);
        inline-size: min(var(--popup-w, 320px), calc(100vw - 16px));
        max-block-size: calc(100vh - 16px);
        overflow: auto;
        background: light-dark(#ffffff, #111820);
        border: 1px solid var(--cw-border);
        border-radius: 12px;
        box-shadow: var(--cw-shadow);
        padding: 4px 12px 10px;
        font-size: 13px;
      }
      header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      h2 {
        margin: 0;
        font-size: 14px;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        gap: 8px;
      }
      li {
        display: grid;
        gap: 2px;
        padding-block-start: 8px;
        border-block-start: 1px solid var(--cw-border-soft);
      }
      .name {
        font-weight: 600;
      }
      .name .muted {
        font-weight: 400;
        font-size: 12px;
      }
      .value {
        font-size: 15px;
      }
      .err {
        color: var(--cw-error);
      }
      .link {
        color: var(--cw-accent);
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-block-size: 24px;
      }
      .link svg.icon {
        inline-size: 14px;
        block-size: 14px;
      }
      @media (max-width: 640px) {
        .popup {
          inset-inline: 0;
          inset-block: auto 0;
          inline-size: auto;
          max-block-size: 60vh;
          border-radius: 12px 12px 0 0;
        }
      }
    `,
  ];
}

customElements.define("cw-point-popup", CwPointPopup);
