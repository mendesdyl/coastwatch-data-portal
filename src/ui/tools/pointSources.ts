// The point popup's value tables, as data: which services of a layer get a row, how each row is read, and how
// a value is written. Pure (no DOM, no OL); reading is pointRead.ts, drawing valuesTable.ts.
import { isJsonpHost } from "../../core/config";
import { chainLength, covers, fallbackAt, layerVia, serviceOf } from "../../core/sourceChain";
import { convertTemp, tempUnitOf, type TempView } from "../../core/temperature";
import type { AppState, Config, IsoDate, LayerConfig, LayerInstance, LayerStyle } from "../../core/types";
import { formatValue, valueDate } from "../../map/pointValue";
import { isServiceDrawn } from "../../map/serviceValue";
import type { ErddapTable } from "../../services/erddapJsonp";
import { erddapPointUrl, serviceSlot } from "../../services/serviceRequests";
import { pointErddapUrl } from "../../services/timeseries";

/** service: ask the drawing service; wms: GetFeatureInfo by relay; outside: the point is off the grid. */
export type Reader = "service" | "wms" | "erddap" | "outside" | "none";

export interface SourceRow {
  /** Position in the layer's chain; 0 = its own source. */
  index: number;
  name: string;
  product: string;
  reader: Reader;
  /** The ERDDAP `.json` request of an "erddap" row. */
  url?: string;
  /** ERDDAP's newest date, asked for because it has nothing for the selected one yet. */
  asOf?: IsoDate;
}

export interface PointArgs {
  config: Pick<Config, "app" | "services">;
  /** The layer's own config (not the one drawing now). */
  cfg: LayerConfig;
  inst: Pick<LayerInstance, "date">;
  state: Pick<AppState, "date" | "time">;
  lon: number;
  lat: number;
  relay: boolean;
  /** Chain position drawing now: its row is always there. */
  active: number;
  lacks(cfg: LayerConfig, index: number, date: IsoDate): boolean;
  /** pointErddapLag(): set when ERDDAP's copy of the layer's own data ends before the date. */
  newest: IsoDate | null;
}

/** A source family the popup lists values for. */
export const hasValues = (cfg: LayerConfig): boolean =>
  cfg.source.type === "thredds-wms" || cfg.source.type === "erddap-picture" || isServiceDrawn(cfg);

/** Who answers: the configured service, else the kind of service. */
function serviceName(config: PointArgs["config"], cfg: LayerConfig): string {
  const s = serviceOf(config, cfg);
  if (s) return s.shortName ?? s.name;
  if (cfg.source.type === "gibs-wmts") return "NASA GIBS";
  if (cfg.source.type === "cmems-wmts") return "Copernicus Marine";
  return cfg.source.type === "thredds-wms" ? "THREDDS" : "ERDDAP";
}

function reading(a: PointArgs, via: LayerConfig, index: number): Pick<SourceRow, "reader" | "url" | "asOf"> {
  if (isServiceDrawn(via)) return { reader: "service" };
  const erddap = (url: string | null) =>
    url && isJsonpHost(a.config.app, url) ? { reader: "erddap" as const, url } : { reader: "none" as const };
  if (via.source.type === "erddap-picture") {
    const url = erddapPointUrl(
      via.source,
      serviceSlot(via.source.time, a.inst, a.state),
      a.lon,
      a.lat,
      "json",
    );
    return url ? erddap(url) : { reader: "outside" };
  }
  if (via.source.type !== "thredds-wms") return { reader: "none" };
  if (a.relay) return { reader: "wms" };
  // The layer's ERDDAP dataset is a copy of its own files, not of a stand-in's.
  if (index !== 0) return { reader: "none" };
  const date = a.newest ?? valueDate(a.inst, a.state);
  const found = erddap(pointErddapUrl(a.cfg, date, a.lon, a.lat, "json"));
  return a.newest && found.reader === "erddap" ? { ...found, asOf: a.newest } : found;
}

/** One row per service that has the date, in chain order, plus the one drawing now. */
export function sourceRows(a: PointArgs): SourceRow[] {
  const date = valueDate(a.inst, a.state);
  const rows: SourceRow[] = [];
  for (let index = 0; index < chainLength(a.cfg); index++) {
    if (index !== a.active && (!covers(a.cfg, index, date) || a.lacks(a.cfg, index, date))) continue;
    const via = layerVia(a.cfg, index);
    rows.push({
      index,
      name: serviceName(a.config, via),
      product: fallbackAt(a.cfg, index)?.product ?? "Original product",
      ...reading(a, via, index),
    });
  }
  return rows;
}

/**
 * ERDDAP's page for the point, and ERDDAP's newest date when the page is for that one. The picture drawing
 * the layer comes first, then the layer's own dataset, then any picture in the chain.
 */
export function blockLink(a: PointArgs): { link: string | null; newest?: IsoDate } {
  const picture = (index: number) => {
    const src = layerVia(a.cfg, index).source;
    return src.type === "erddap-picture"
      ? erddapPointUrl(src, serviceSlot(src.time, a.inst, a.state), a.lon, a.lat)
      : null;
  };
  const drawn = picture(a.active);
  if (drawn) return { link: drawn };
  const own = pointErddapUrl(a.cfg, a.newest ?? valueDate(a.inst, a.state), a.lon, a.lat);
  if (own) return { link: own, ...(a.newest ? { newest: a.newest } : {}) };
  for (let i = 0; i < chainLength(a.cfg); i++) {
    const link = picture(i);
    if (link) return { link };
  }
  return { link: null };
}

/** The value of an ERDDAP point table (its last column), in the layer's units; null = no data. */
export function tableValue(
  table: ErddapTable,
  style: Partial<Pick<LayerStyle, "units" | "temperature">>,
): number | null {
  const i = table.columnNames.length - 1;
  const v = table.rows[0]?.[i];
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const from = tempUnitOf(table.columnUnits[i] ?? undefined);
  const to = tempUnitOf(style.units);
  if (!from || !to || style.temperature === "none") return v;
  return convertTemp(v, from, to, style.temperature ?? "absolute");
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** A layer value as written in the table, in the temperature unit on show. */
export const shownValue = (v: number, view: TempView | null): string =>
  formatValue(view?.converted ? round2(view.show(v)) : v);

/** A class of an approximate value ("293.15 to 293.3"). One more digit than a value, or it reads as a point. */
export function intervalText(interval: [number | null, number | null], view: TempView | null): string {
  const [lo, hi] = interval.map((n) =>
    n === null ? null : String(view?.converted ? round2(view.show(n)) : Number(n.toPrecision(5))),
  );
  return lo === null ? `below ${hi}` : hi === null ? `${lo} or more` : `${lo} to ${hi}`;
}

/** The layers among `uids` that are no longer shown: removed, or hidden. */
export function goneUids(
  uids: Iterable<string>,
  layers: readonly Pick<LayerInstance, "uid" | "visible">[],
): string[] {
  const shown = new Set(layers.filter((l) => l.visible).map((l) => l.uid));
  return [...uids].filter((u) => !shown.has(u));
}
