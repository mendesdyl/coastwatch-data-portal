// Point values on click. Click the map (or press Enter on the focused map for the map centre) and a small
// popup shows, per visible gridded layer, a table of that layer's sources and their value at the point
// (pointSources.ts says which rows, pointRead.ts reads them, valuesTable.ts draws them), plus lat/lon.
//   - Repainted services (GIBS, Copernicus Marine, ERDDAP images) are asked directly.
//   - THREDDS: WMS GetFeatureInfo through the relay (app.json relay.url); without it, the layer's ERDDAP
//     dataset by JSONP (services/erddapJsonp.ts). ERDDAP pictures are read the same way.
// NOAA's ERDDAP copy can lag the map; when snapshots/erddap.json (read on the first click) says ERDDAP has no
// data for the date yet, its newest date is asked for and linked, and the value says so.
// The box opens at once with "Loading…" cells; temperatures follow ctx.temps, with a K / °C / °F switch.
// It follows the layer list: a layer removed or hidden takes its block, pages and pending query with it, and
// with nothing left the box (and its marker) goes.
// Features of visible overlay layers under the click (KML placemarks, ArcGIS features, snapshot points) get a
// section in the same box, in draw order with the value blocks: name, fields, a live reading, the layer's HTML
// description (sanitised) and links. What each layer shows is its `popup` config (services/featurePopup.ts);
// a layer with `popup.query` asks its ArcGIS service for the features at the click (nothing found = no section).
// The box shows one page at a time: every feature card is a page (layers in draw order, top first), and all the
// value blocks together are the last page, "Values". With more than one page the header has a stepper
// (previous / "2 of 5" / next, also Left/Right while focus is in the box). The page's feature is outlined on the map.
// Esc or the close button closes it and gives focus back to the map. On phones it is a bottom sheet.
import { css, html, nothing, type PropertyValues } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { CwElement } from "../base";
import { isCorsHost } from "../../core/config";
import { tempUnitOf } from "../../core/temperature";
import { resolveFeaturePopup } from "../../core/ui";
import type { LayerConfig, LayerInstance, LonLat } from "../../core/types";
import { esriToOl } from "../../map/esriGeometry";
import { featureHitsAt } from "../../map/featureHits";
import { pointQuery, type PointEvent, type PointQuery } from "../../map/pointQuery";
import { valueDate } from "../../map/pointValue";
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
import { pointErddapLag } from "../../services/timeseries";
import { icon } from "../icons";
import type { Geometry } from "ol/geom";
import { currentPageIndex, pageCount, pageKey, popupPages, stepForKey, type PopupPage } from "./popupPages";
import { tableStyles } from "../tableStyles";
import { unitStyles } from "../tooltip";
import "./cw-temp-unit";
import { readValue, type Reading } from "./pointRead";
import { blockLink, goneUids, hasValues, sourceRows, type PointArgs } from "./pointSources";
import { valueBlock, valueStyles, type ValueBlock } from "./valuesTable";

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
    blocks: { state: true },
    sections: { state: true },
    pos: { state: true },
    pageKey: { state: true },
  };
  declare point: LonLat | null;
  declare blocks: ValueBlock[];
  declare sections: Section[];
  declare pos: { x: number; y: number } | null;
  /** Key of the page on show (null until the box opens). Tracked by key so late pages do not move the user. */
  declare pageKey: string | null;

  constructor() {
    super();
    this.point = null;
    this.blocks = [];
    this.sections = [];
    this.pos = null;
    this.pageKey = null;
  }

  // Values are read once, at the click; a later date change is not followed. Layers leaving are (prune()).
  protected override watches(): boolean {
    return false;
  }

  protected override watchesSources(): boolean {
    return true; // the "On the map" badge follows a switch
  }

  protected override watchesTemps(): boolean {
    return true;
  }

  private q: PointQuery | null = null;
  private off: (() => void) | null = null;
  private abort: AbortController | null = null;
  private offLayers: (() => void) | null = null;
  /** Layers the last click is about (blocks, sections, pending queries) that are still shown. */
  private live = new Set<string>();
  private onMove = () => this.place();
  private pages: PopupPage[] = [];
  private pageIdx = 0;
  /** Map geometry of the feature behind a page (see `pageKey()`); query results have none. */
  private geoms = new Map<string, Geometry | null>();
  private hlKey: string | null = null;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.pages = popupPages(this.blocks.length, this.sections);
    this.pageIdx = Math.max(0, currentPageIndex(this.pages, this.pageKey, this.pageIdx));
    const cur = this.pages[this.pageIdx];
    if (cur && cur.key !== this.pageKey) this.pageKey = cur.key;
  }

  protected override updated(_changed: PropertyValues): void {
    if (this.ctx && !this.q) {
      this.q = pointQuery(this.ctx.map);
      this.off = this.q.onPoint((e) => void this.open(e));
      this.ctx.map.map.on("postrender", this.onMove);
      this.offLayers = this.ctx.store.subscribe((next, prev) => {
        if (next.layers !== prev.layers) this.prune();
      });
    }
    // Every update: a page change resizes the box.
    this.place();
    const cur = this.point ? this.pages[this.pageIdx] : undefined;
    const hl = cur?.kind === "feature" ? cur.key : null;
    if (hl !== this.hlKey) {
      this.hlKey = hl;
      this.q?.setHighlight(
        cur?.kind === "feature" ? (this.geoms.get(pageKey(cur.uid, cur.cardKey)) ?? null) : null,
      );
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.off?.();
    this.offLayers?.();
    this.ctx?.map.map.un("postrender", this.onMove);
    this.abort?.abort();
    document.removeEventListener("keydown", this.onKey, true);
    this.q = null;
  }

  private onKey = (e: KeyboardEvent) => {
    if (!this.point) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      this.close(true);
      return;
    }
    const path = e.composedPath();
    if (!path.includes(this)) return;
    const t = path[0];
    const typing =
      t instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
    const d = stepForKey(e, typing);
    if (d === 0 || this.pages.length < 2) return;
    e.stopPropagation();
    e.preventDefault();
    this.step(d);
  };

  /** One page back or on; stays put at the ends. */
  private step(d: -1 | 1): void {
    const next = this.pages[this.pageIdx + d];
    if (next) this.pageKey = next.key;
  }

  /** Drop what belongs to layers that were removed or hidden; nothing left closes the box. */
  private prune(): void {
    const gone = goneUids(this.live, this.ctx.store.get().layers);
    if (!gone.length) return;
    gone.forEach((uid) => this.live.delete(uid));
    this.blocks = this.blocks.filter((b) => this.live.has(b.uid));
    this.sections = this.sections.filter((s) => this.live.has(s.uid));
    if (!this.live.size) this.close(false);
  }

  close(refocus: boolean): void {
    this.abort?.abort();
    this.live = new Set();
    this.point = null;
    this.blocks = [];
    this.sections = [];
    this.pageKey = null;
    this.pageIdx = 0;
    this.geoms = new Map();
    this.q?.setMarker("value", null);
    this.q?.setHighlight(null);
    this.hlKey = null;
    document.removeEventListener("keydown", this.onKey, true);
    if (refocus) this.ctx.map.map.getTargetElement()?.focus();
  }

  /**
   * Ask about the point of `e`: one value block per visible gridded layer (cells filled as answers arrive) and one
   * section per visible layer with features under the click, all in draw order, top layer first.
   */
  async open(e: PointEvent): Promise<void> {
    const lonLat = e.lonLat;
    const { config, store } = this.ctx;
    const state = store.get();
    const top = [...state.layers].reverse();
    const orderOf = (uid: string) => top.findIndex((i) => i.uid === uid);
    const layers = top.flatMap((inst) => {
      const own = config.layers.get(inst.id);
      // As drawn now: a layer may have moved to a replacement service.
      const cfg = own && this.ctx.active.cfgFor(own, inst);
      return inst.visible && own && cfg && (hasValues(cfg) || hasValues(own)) ? [{ inst, own }] : [];
    });
    // Feature layers: those with features on the map are read now; `popup.query` layers ask their service.
    const featureLayers = top.flatMap((inst) => {
      const cfg = config.layers.get(inst.id);
      const gridded = layers.some((l) => l.inst.uid === inst.uid);
      const popup = cfg && inst.visible && !gridded ? effectivePopup(cfg) : null;
      return cfg && popup ? [{ inst, cfg, popup }] : [];
    });
    const byUid = new Map(featureLayers.map((l) => [l.inst.uid, l]));
    const fp = resolveFeaturePopup(config.app);
    const hits = featureLayers.length
      ? featureHitsAt(this.ctx.map.map, e.pixel, (uid) => byUid.has(uid))
      : [];
    const sections: Section[] = [];
    const geoms = new Map<string, Geometry | null>();
    for (const h of hits) {
      const l = byUid.get(h.uid);
      if (!l || l.popup.query) continue;
      const title = l.cfg.shortTitle ?? l.cfg.title;
      const cards: FeatureCard[] = [];
      h.features.forEach((f, i) => {
        const card = resolveCard(l.popup, f, title, i);
        if (!card) return;
        cards.push(card);
        if (!geoms.has(pageKey(h.uid, card.key))) geoms.set(pageKey(h.uid, card.key), f.olGeometry);
      });
      if (cards.length) sections.push(this.section(l.inst, l.cfg, cards));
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
    const args = layers.map(({ inst, own }): PointArgs => {
      return {
        config,
        cfg: own,
        inst,
        state,
        lon,
        lat,
        relay,
        active: this.ctx.active.get(inst.uid).index,
        lacks: this.ctx.coverage.lacks,
        newest: null,
      };
    });
    const blocks = layers.map(({ inst, own }, i): ValueBlock => {
      const a = args[i] as PointArgs;
      const picture = own.source.type === "erddap-picture" ? own.source : null;
      return {
        uid: inst.uid,
        order: orderOf(inst.uid),
        title: own.shortTitle ?? own.title,
        date: valueDate(inst, state),
        style: own.style ?? { units: picture?.colorBar.units ?? "" },
        rows: sourceRows(a).map((r) => ({ ...r, result: { state: "loading" } as Reading })),
        link: null,
      };
    });
    const live = (this.live = new Set([
      ...blocks.map((b) => b.uid),
      ...sections.map((s) => s.uid),
      ...queries.map((q) => q.inst.uid),
    ]));
    const loading = (l: (typeof queries)[number]): Section => this.section(l.inst, l.cfg, [], "loading");
    // Opened at once when there is something to show; otherwise only once a query finds something.
    let opened = false;
    const show = () => {
      opened = true;
      this.blocks = blocks.filter((b) => live.has(b.uid));
      this.geoms = geoms;
      this.hlKey = null;
      this.pageKey = null;
      this.pageIdx = 0;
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
    const values = this.readBlocks(
      blocks.map((b) => b.uid),
      args,
      abort.signal,
    );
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
      if (abort.signal.aborted || !live.has(l.inst.uid)) return;
      const cards: FeatureCard[] = [];
      found.forEach((f, i) => {
        const card = resolveCard(l.popup, f, title, i);
        if (!card) return;
        cards.push(card);
        const k = pageKey(l.inst.uid, card.key);
        if (!geoms.has(k)) geoms.set(k, esriToOl(f.geometry));
      });
      const sec = cards.length ? this.section(l.inst, l.cfg, cards) : null;
      if (!sec) live.delete(l.inst.uid);
      if (!opened && !sec) return;
      const rest = this.sections.filter((x) => x.uid !== l.inst.uid);
      this.sections = (sec ? [...rest, sec] : rest).sort((a, b) => a.order - b.order);
      if (!opened) show();
      else if (!live.size) this.close(false);
      for (const card of cards) this.enrich(l.inst.uid, card, abort.signal);
    });
    await Promise.all([values, ...done]);
    if (timer) clearTimeout(timer);
  }

  private patchBlock(uid: string, patch: (b: ValueBlock) => Partial<ValueBlock>): void {
    this.blocks = this.blocks.map((b) => (b.uid === uid ? { ...b, ...patch(b) } : b));
  }

  /** Every row at once; ERDDAP's rows and links wait for its newest dates, so a lagging copy is asked right. */
  private async readBlocks(uids: string[], args: PointArgs[], signal: AbortSignal): Promise<void> {
    if (!args.length) return;
    const snapshot = within(this.ctx.snapshots.erddap(), ERDDAP_WAIT_MS, null);
    const read = async (uid: string, a: PointArgs, row: ValueBlock["rows"][number]) => {
      const result = await readValue(this.ctx, { ...a, row, signal });
      if (signal.aborted) return;
      this.patchBlock(uid, (b) => ({
        rows: b.rows.map((r) => (r.index === row.index ? { ...r, result } : r)),
      }));
    };
    await Promise.all(
      args.map(async (a, i) => {
        const uid = uids[i] as string;
        const rows = () => sourceRows(a).map((r) => ({ ...r, result: { state: "loading" } as Reading }));
        const first = rows();
        const early = first.filter((r) => r.reader === "service" || r.reader === "wms");
        const reads = early.map((r) => read(uid, a, r));
        const erddap = (await snapshot)?.datasets;
        if (signal.aborted) return;
        const date = valueDate(a.inst, a.state);
        const newest = pointErddapLag(a.cfg, date, erddap);
        const now = { ...a, newest };
        const late = sourceRows(now).filter((r) => r.reader !== "service" && r.reader !== "wms");
        this.patchBlock(uid, (b) => ({
          rows: b.rows.map((r) => {
            const l = late.find((x) => x.index === r.index);
            return l ? { ...l, result: r.result } : r;
          }),
          ...blockLink(now),
        }));
        await Promise.all([
          ...reads,
          ...late.map((r) => read(uid, now, { ...r, result: { state: "loading" } })),
        ]);
      }),
    );
  }

  private section(
    inst: LayerInstance,
    cfg: LayerConfig,
    cards: FeatureCard[],
    state: Section["state"] = "ready",
  ): Section {
    const order = [...this.ctx.store.get().layers].reverse().findIndex((i) => i.uid === inst.uid);
    return { uid: inst.uid, order, title: cfg.shortTitle ?? cfg.title, state, cards };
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
      e.resolution,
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

  /** A feature page: the layer's name above the card. */
  private featureView(p: Extract<PopupPage, { kind: "feature" }>) {
    const card = this.sections.find((x) => x.uid === p.uid)?.cards.find((c) => c.key === p.cardKey);
    return html`<li class="feature" data-uid=${p.uid} data-kind="feature">
      <section aria-labelledby="pp-layer">
        <div class="name" id="pp-layer">${p.layerTitle}</div>
        ${card ? this.cardView(card) : nothing}
      </section>
    </li>`;
  }

  private stepper() {
    const n = this.pages.length;
    const btn = (d: -1 | 1, label: string, ic: "chevronLeft" | "chevronRight") => {
      const off = this.pageIdx + d < 0 || this.pageIdx + d >= n;
      // aria-disabled, not disabled: a button that was just pressed keeps focus when it reaches the end.
      return html`<button
        class="icon-btn step"
        aria-label=${label}
        title=${label}
        aria-disabled=${off ? "true" : "false"}
        @click=${() => this.step(d)}
      >
        ${icon(ic)}
      </button>`;
    };
    return html`<div class="stepper">
      ${btn(-1, "Previous item", "chevronLeft")}
      <span class="count" aria-live="polite">${pageCount(this.pageIdx, n)}</span>
      ${btn(1, "Next item", "chevronRight")}
    </div>`;
  }

  override render() {
    if (!this.point) return nothing;
    const [lon, lat] = this.point;
    const label = coordLabel(lon, lat);
    const { config } = this.ctx;
    const { width } = resolveFeaturePopup(config.app);
    const cur = this.pages[this.pageIdx];
    const pending = this.sections.filter((s) => s.state === "loading");
    const blocks = [...this.blocks].sort((a, b) => a.order - b.order);
    const natives = new Set(
      blocks.flatMap((b) => (b.style.temperature === "none" ? [] : (tempUnitOf(b.style.units) ?? []))),
    );
    // Layers in different units: no button is pressed until the user picks one for all.
    const native = natives.size === 1 ? [...natives][0] : null;
    const unit = this.ctx.temps.get();
    const onMap = (uid: string) => {
      const a = this.ctx.active.get(uid);
      return a.status === "failed" ? null : a.index;
    };
    return html`<div
      class="popup"
      style=${`--popup-w:${width}px`}
      role="dialog"
      aria-labelledby="pp-title"
      tabindex="-1"
      data-lat=${formatCoord(lat)}
      data-lon=${formatCoord(lon)}
    >
      <header>
        <h2 id="pp-title">Details at <span class="coords">${label}</span></h2>
        ${this.pages.length > 1 ? this.stepper() : nothing}
        <button
          class="icon-btn"
          aria-label="Close point values"
          title="Close (Esc)"
          @click=${() => this.close(true)}
        >
          ${icon("close")}
        </button>
      </header>
      ${
        pending.length
          ? html`<div class="pending muted">
              ${pending.length === 1 ? `Checking ${pending[0]?.title}…` : `Checking ${pending.length} more layers…`}
            </div>`
          : nothing
      }
      ${
        cur?.kind === "values" && natives.size
          ? html`<div class="units"><cw-temp-unit .ctx=${this.ctx} .native=${native}></cw-temp-unit></div>`
          : nothing
      }
      <ul aria-live="polite">
        ${
          cur?.kind === "feature"
            ? this.featureView(cur)
            : blocks.map((b) => valueBlock(config, b, onMap(b.uid), unit))
        }
      </ul>
    </div>`;
  }

  static override styles = [
    ...CwElement.styles,
    unitStyles,
    tableStyles,
    valueStyles,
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
        inline-size: min(var(--popup-w, 420px), calc(100vw - 16px));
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
        flex: 1 1 0;
        min-inline-size: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .stepper {
        flex: none;
        display: inline-flex;
        align-items: center;
      }
      .stepper .count {
        font-size: 12px;
        color: var(--cw-fg-muted);
        white-space: nowrap;
        padding-inline: 2px;
      }
      .icon-btn.step {
        inline-size: 28px;
        block-size: 28px;
      }
      .icon-btn.step[aria-disabled="true"] {
        opacity: 0.4;
        cursor: default;
      }
      .icon-btn.step[aria-disabled="true"]:hover {
        background: none;
        color: var(--cw-fg-muted);
      }
      header .icon-btn {
        flex: none;
      }
      .pending {
        font-size: 12px;
        padding-block-end: 4px;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
      }
      li {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 6px;
        padding-block-start: 8px;
        border-block-start: 1px solid var(--cw-border-soft);
      }
      /* Between two layers: a divide that can't be read as another table line. */
      li + li {
        margin-block-start: 14px;
        padding-block-start: 14px;
        border-block-start: 3px solid var(--cw-border);
      }
      .units {
        display: flex;
        justify-content: flex-end;
        padding-block-end: 6px;
      }
      .name {
        font-weight: 600;
      }
      .name .muted {
        font-weight: 400;
        font-size: 12px;
      }
      .value {
        font-size: 16px;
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
