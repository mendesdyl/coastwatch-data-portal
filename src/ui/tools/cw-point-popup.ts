// Point values on click. Click the map (or press Enter on the focused map for the map centre) and a small
// popup lists every visible gridded layer's value at that point with its units, plus lat/lon.
//   - With the relay (app.json relay.url): WMS GetFeatureInfo through relayFetch gives the value.
//   - Without it: THREDDS sends no CORS headers, so the popup gives the lat/lon and, per layer, an
//     "Open value in ERDDAP" link for that point and date.
// NOAA's ERDDAP copy can lag the map; when snapshots/erddap.json (read on the first click) says ERDDAP has no
// data for the date yet, the row says how far ERDDAP goes and links that newest date instead of a 404.
// Features of visible overlay layers under the click (KML placemarks, ArcGIS features, snapshot points) get a
// section in the same box, in draw order with the gridded rows: name, fields, a live reading, the layer's HTML
// description (sanitised) and links. What each layer shows is its `popup` config (services/featurePopup.ts);
// a layer with `popup.query` asks its ArcGIS service for the features at the click (nothing found = no section).
// Esc or the close button closes it and gives focus back to the map. On phones it is a bottom sheet.
import { css, html, nothing } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { CwElement } from "../base";
import { shortDateLabel } from "../../core/dates";
import { isCorsHost, isFrameHost } from "../../core/config";
import { resolveFeaturePopup, resolvePointFrame } from "../../core/ui";
import type { AppState, IsoDate, LayerConfig, LayerInstance, LonLat } from "../../core/types";
import { featureHitsAt } from "../../map/featureHits";
import { pointQuery, type PointEvent, type PointQuery } from "../../map/pointQuery";
import { featureInfoUrl, formatValue, isGridded, parseFeatureInfo, valueDate } from "../../map/pointValue";
import { fetchLive } from "../../services/featureLive";
import {
  arcgisQueryUrl,
  DEFAULT_MAX_RECORDS,
  DEFAULT_TOLERANCE_PX,
  effectivePopup,
  parseArcgisQuery,
  queryDistanceMetres,
  resolveCard,
  type FeatureCard,
  type FeatureInput,
} from "../../services/featurePopup";
import { relayBase, relayFetch } from "../../services/relay";
import { plainTextHtml, sanitizeHtml } from "../../services/sanitizeHtml";
import { formatCoord } from "../../services/dataAccess";
import { within } from "../../services/snapshots";
import { pointErddapLag, pointErddapUrl } from "../../services/timeseries";
import "./cw-erddap-frame";
import { icon } from "../icons";
import { renderUnits, unitStyles } from "../tooltip";

type Row = {
  uid: string;
  /** Position in draw order, top of the map first (shared with the feature sections). */
  order: number;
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

/** A feature card as shown: the resolved card plus what arrives later. */
type Card = FeatureCard & {
  /** Sanitised description markup; the description is not shown until this is set. */
  descHtml?: string;
  /** undefined: no live reading configured; "loading"; null: the fetch failed (the line is left out). */
  liveState?: "loading" | string[] | null;
};

/** One layer's features at the click. */
type Section = {
  uid: string;
  order: number;
  title: string;
  state: "loading" | "ready";
  cards: Card[];
  limit: number;
  expanded: boolean;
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
    sections: { state: true },
    pos: { state: true },
  };
  declare point: LonLat | null;
  declare rows: Row[];
  declare sections: Section[];
  declare pos: { x: number; y: number } | null;

  constructor() {
    super();
    this.point = null;
    this.rows = [];
    this.sections = [];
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
      this.off = this.q.onPoint((e) => void this.open(e));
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
    this.sections = [];
    this.q?.setMarker("value", null);
    document.removeEventListener("keydown", this.onKey, true);
    if (refocus) this.ctx.map.map.getTargetElement()?.focus();
  }

  /**
   * Ask about the point of `e`: one row per visible gridded layer (values filled in when a relay is set) and one
   * section per visible layer with features under the click, all in draw order, top layer first.
   */
  async open(e: PointEvent): Promise<void> {
    const lonLat = e.lonLat;
    const { config, store } = this.ctx;
    const state = store.get();
    const top = [...state.layers].reverse();
    const orderOf = (uid: string) => top.findIndex((i) => i.uid === uid);
    const layers = top.flatMap((inst) => {
      const cfg = config.layers.get(inst.id);
      return inst.visible && cfg && isGridded(cfg) ? [{ inst, cfg }] : [];
    });
    // Feature layers: those with features on the map are read now; `popup.query` layers ask their service.
    const featureLayers = top.flatMap((inst) => {
      const cfg = config.layers.get(inst.id);
      const popup = cfg && inst.visible && !isGridded(cfg) ? effectivePopup(cfg) : null;
      return cfg && popup ? [{ inst, cfg, popup }] : [];
    });
    const byUid = new Map(featureLayers.map((l) => [l.inst.uid, l]));
    const fp = resolveFeaturePopup(config.app);
    const hits = featureLayers.length
      ? featureHitsAt(this.ctx.map.map, e.pixel, (uid) => byUid.has(uid))
      : [];
    const sections: Section[] = [];
    for (const h of hits) {
      const l = byUid.get(h.uid);
      if (!l || l.popup.query) continue;
      const title = l.cfg.shortTitle ?? l.cfg.title;
      const cards = h.features.flatMap((f, i) => resolveCard(l.popup, f, title, i) ?? []);
      if (cards.length)
        sections.push(this.section(l.inst, l.cfg, l.popup.maxFeatures ?? fp.maxFeatures, cards));
    }
    const queries = featureLayers.filter((l) => l.popup.query && l.cfg.source.type === "arcgis-mapserver");
    if (layers.length === 0 && sections.length === 0 && queries.length === 0) {
      if (this.point) this.close(false);
      return;
    }
    const onlyQueries = layers.length === 0 && sections.length === 0;
    // With only service queries to go on, the old popup would sit at the wrong place while they run.
    if (onlyQueries && this.point) this.close(false);
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    const relay = relayBase(config.app) !== null;
    const [lon, lat] = lonLat;
    let rows: Row[] = [];
    if (layers.length) {
      // Fetched once, on the first click; without it (missing, slow) the links stay as they are.
      const erddap = (await within(this.ctx.snapshots.erddap(), ERDDAP_WAIT_MS, null))?.datasets;
      if (abort.signal.aborted) return;
      const maxFrames = resolvePointFrame(config.app).maxFrames;
      let frames = 0;
      rows = layers.map(({ inst, cfg }) => {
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
          order: orderOf(inst.uid),
          title: cfg.shortTitle ?? cfg.title,
          date,
          units: cfg.style?.units ?? "",
          link,
          ...(frameSrc ? { frameSrc } : {}),
          ...(newest ? { newest } : {}),
          state: relay ? "loading" : "link",
        } satisfies Row;
      });
    }
    const loading = (l: (typeof queries)[number]): Section =>
      this.section(l.inst, l.cfg, l.popup.maxFeatures ?? fp.maxFeatures, [], "loading");
    // Opened at once when there is something to show; otherwise only once a query finds something.
    let opened = false;
    const show = () => {
      opened = true;
      this.rows = rows;
      this.point = lonLat;
      this.q?.setMarker("value", lonLat);
      document.addEventListener("keydown", this.onKey, true);
      void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(".popup")?.focus());
    };
    if (!onlyQueries) {
      this.sections = [...sections, ...queries.map(loading)].sort((a, b) => a.order - b.order);
      show();
    }
    for (const c of sections.flatMap((x) => x.cards.map((card) => ({ uid: x.uid, card })))) {
      this.enrich(c.uid, c.card, abort.signal);
    }
    const values = relay
      ? layers.map(async ({ inst, cfg }) => {
          const patch = await this.fetchValue(cfg, inst, state, lon, lat, abort.signal);
          if (abort.signal.aborted) return;
          this.rows = this.rows.map((r) => (r.uid === inst.uid ? { ...r, ...patch } : r));
        })
      : [];
    // Service queries run alongside; a layer that finds nothing drops out of the popup. With nothing else to
    // show, a click waits `queryWaitMs` for a first hit and otherwise opens nothing.
    const timer = onlyQueries
      ? setTimeout(() => {
          if (!opened) abort.abort();
        }, fp.queryWaitMs)
      : null;
    const done = queries.map(async (l) => {
      const title = l.cfg.shortTitle ?? l.cfg.title;
      const found = l.popup.query ? await this.queryFeatures(l.cfg, l.popup.query, e, abort.signal) : [];
      if (abort.signal.aborted) return;
      const cards = found.flatMap((f, i) => resolveCard(l.popup, f, title, i) ?? []);
      const sec = cards.length
        ? this.section(l.inst, l.cfg, l.popup.maxFeatures ?? fp.maxFeatures, cards)
        : null;
      if (!opened && !sec) return;
      const rest = this.sections.filter((x) => x.uid !== l.inst.uid);
      this.sections = (sec ? [...rest, sec] : rest).sort((a, b) => a.order - b.order);
      if (!opened) show();
      for (const card of cards) this.enrich(l.inst.uid, card, abort.signal);
    });
    await Promise.all([...values, ...done]);
    if (timer) clearTimeout(timer);
  }

  private section(
    inst: LayerInstance,
    cfg: LayerConfig,
    limit: number,
    cards: FeatureCard[],
    state: Section["state"] = "ready",
  ): Section {
    const order = [...this.ctx.store.get().layers].reverse().findIndex((i) => i.uid === inst.uid);
    return { uid: inst.uid, order, title: cfg.shortTitle ?? cfg.title, state, cards, limit, expanded: false };
  }

  /** The features a layer's service has at the click, or none (no relay and no CORS, an error, an abort). */
  private async queryFeatures(
    cfg: LayerConfig,
    query: { layer: number; tolerancePx?: number; maxRecords?: number },
    e: PointEvent,
    signal: AbortSignal,
  ): Promise<FeatureInput[]> {
    if (cfg.source.type !== "arcgis-mapserver") return [];
    const app = this.ctx.config.app;
    const url = arcgisQueryUrl(
      cfg.source.url,
      query.layer,
      e.lonLat,
      queryDistanceMetres(e.resolution, e.lonLat[1], query.tolerancePx ?? DEFAULT_TOLERANCE_PX),
      query.maxRecords ?? DEFAULT_MAX_RECORDS,
    );
    try {
      const res = isCorsHost(app, url)
        ? await fetch(url, { signal })
        : await relayFetch(app, url, { signal });
      return res?.ok ? parseArcgisQuery(await res.json()) : [];
    } catch {
      return [];
    }
  }

  private patchCard(uid: string, key: string, patch: Partial<Card>): void {
    this.sections = this.sections.map((s) =>
      s.uid === uid ? { ...s, cards: s.cards.map((c) => (c.key === key ? { ...c, ...patch } : c)) } : s,
    );
  }

  /** Starts what a card fills in later: the sanitised description and the live reading. */
  private enrich(uid: string, card: Card, signal: AbortSignal): void {
    if (card.description) {
      const d = card.description;
      if (d.mode === "text") this.patchCard(uid, card.key, { descHtml: plainTextHtml(d.raw) });
      else
        void sanitizeHtml(d.raw).then(
          (descHtml) => {
            if (!signal.aborted) this.patchCard(uid, card.key, { descHtml });
          },
          () => undefined,
        );
    }
    if (card.live) {
      this.patchCard(uid, card.key, { liveState: "loading" });
      void fetchLive(card.live, signal).then((lines) => {
        if (!signal.aborted) this.patchCard(uid, card.key, { liveState: lines });
      });
    }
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

  /** An image that failed (many swath thumbnails 404) is hidden rather than shown broken. */
  private imageError = {
    capture: true,
    handleEvent: (e: Event) => {
      if (e.target instanceof HTMLImageElement) e.target.hidden = true;
    },
  };

  private cardView(c: Card) {
    const live = c.liveState;
    return html`<div class="card" data-key=${c.key}>
      <div class="ftitle">${c.title}</div>
      ${
        c.rows.length
          ? html`<dl class="fields">
              ${c.rows.map(
                (r) =>
                  html`<dt>${r.label}</dt>
                    <dd>${r.value}${r.units ? html` <span class="muted">${r.units}</span>` : nothing}</dd>`,
              )}
            </dl>`
          : nothing
      }
      ${live === "loading" ? html`<div class="live muted">Loading reading…</div>` : nothing}
      ${Array.isArray(live) ? live.map((line) => html`<div class="live">${line}</div>`) : nothing}
      ${
        c.descHtml
          ? html`<div class="desc" @error=${this.imageError}>${unsafeHTML(c.descHtml)}</div>`
          : nothing
      }
      ${c.links.map(
        (l) =>
          html`<a
            class="link"
            href=${l.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label=${`${l.label}: ${c.title}`}
            >${l.label} ${icon("external")}</a
          >`,
      )}
    </div>`;
  }

  private sectionView(s: Section, index: number) {
    const shown = s.expanded ? s.cards : s.cards.slice(0, s.limit);
    const more = s.cards.length - shown.length;
    const id = `pp-s-${index}`;
    return html`<li class="feature" data-uid=${s.uid} data-kind="feature">
      <section aria-labelledby=${id}>
        <div class="name" id=${id}>${s.title}</div>
        ${s.state === "loading" ? html`<div class="val"><span class="muted">Loading…</span></div>` : nothing}
        ${shown.map((c) => this.cardView(c))}
        ${
          more > 0 || (s.expanded && s.cards.length > s.limit)
            ? html`<button
                class="more"
                aria-expanded=${s.expanded ? "true" : "false"}
                @click=${() => {
                  this.sections = this.sections.map((x) =>
                    x.uid === s.uid ? { ...x, expanded: !x.expanded } : x,
                  );
                }}
              >
                ${s.expanded ? "Show fewer" : `Show ${more} more`}
              </button>`
            : nothing
        }
      </section>
    </li>`;
  }

  override render() {
    if (!this.point) return nothing;
    const [lon, lat] = this.point;
    const label = coordLabel(lon, lat);
    const { config } = this.ctx;
    const width = Math.max(
      this.rows.some((r) => r.frameSrc) ? resolvePointFrame(config.app).popupWidth : 0,
      this.sections.length ? resolveFeaturePopup(config.app).width : 0,
    );
    const items = [
      ...this.rows.map((r) => ({ order: r.order, view: this.rowView(r) })),
      ...this.sections.map((s, i) => ({ order: s.order, view: this.sectionView(s, i) })),
    ].sort((a, b) => a.order - b.order);
    return html`<div
      class="popup"
      style=${width ? `--popup-w:${width}px` : nothing}
      role="dialog"
      aria-labelledby="pp-title"
      tabindex="-1"
      data-lat=${formatCoord(lat)}
      data-lon=${formatCoord(lon)}
    >
      <header>
        <h2 id="pp-title">Details at <span class="coords">${label}</span></h2>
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
        ${items.map((i) => i.view)}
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
      .card {
        display: grid;
        gap: 4px;
        padding-block: 6px;
      }
      .card + .card {
        border-block-start: 1px solid var(--cw-border-soft);
      }
      .ftitle {
        font-weight: 600;
        overflow-wrap: anywhere;
      }
      .fields {
        display: grid;
        grid-template-columns: max-content 1fr;
        gap: 2px 10px;
        margin: 0;
        font-size: 12px;
      }
      .fields dt {
        color: var(--cw-fg-muted);
      }
      .fields dd {
        margin: 0;
        overflow-wrap: anywhere;
      }
      .live {
        font-size: 13px;
      }
      .desc {
        max-block-size: 240px;
        overflow: auto;
        font-size: 12px;
        overflow-wrap: anywhere;
        border: 1px solid var(--cw-border-soft);
        border-radius: 6px;
        padding: 4px 6px;
      }
      .desc table {
        inline-size: 100%;
        border-collapse: collapse;
        font-size: 12px;
      }
      .desc td,
      .desc th {
        padding: 2px 4px;
        text-align: start;
        vertical-align: top;
      }
      .desc tr:nth-child(even) {
        background: var(--cw-surface-2);
      }
      .desc img {
        max-inline-size: 100%;
        block-size: auto;
      }
      .desc a {
        color: var(--cw-accent);
      }
      .more {
        justify-self: start;
        min-block-size: 24px;
        padding: 2px 8px;
        border: 1px solid var(--cw-border);
        border-radius: 6px;
        background: var(--cw-surface-2);
        color: var(--cw-fg);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .more:hover {
        background: var(--cw-surface-3);
      }
      .more:focus-visible {
        outline: 2px solid var(--cw-focus);
        outline-offset: 2px;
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
