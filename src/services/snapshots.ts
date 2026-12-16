// Snapshots: JSON (and mirrored files) written to public/snapshots/ by the scheduled GitHub Action
// (scripts/snapshot/*, milestone M9). They carry what the browser can't fetch itself because the
// source host sends no CORS headers. Every reader must cope with a snapshot being missing or stale.
import type { IsoDate, IsoTime } from "../core/types";

/** public/snapshots/latest.json */
export interface LatestSnapshot {
  generated: string; // ISO timestamp
  layers: Record<
    string, // layer id
    {
      /** Most recent date with data. */
      latest: IsoDate;
      /** For sub-daily layers, the latest time on that date. */
      latestTime?: IsoTime;
      /** First date with data, when known. */
      start?: IsoDate;
      /** For sub-daily layers, the time of day of the first slot on `start`, when known. */
      startTime?: IsoTime;
      /** Geographic coverage [w, s, e, n] from WCS/capabilities, when known. */
      extent?: [number, number, number, number];
    }
  >;
}

/** public/snapshots/sectors/<layer id>.json: high-res (time code f) sector files per date. */
export interface SectorSnapshot {
  generated: string;
  /** date → sector files available that day, as paths relative to the layer's source.base. */
  dates: Record<IsoDate, { sector: string; path: string; extent: [number, number, number, number] }[]>;
}

/**
 * public/snapshots/slots.json: which grid slots of each sub-daily layer have a file, per UTC day, for the
 * last `days` days ending on the day it was generated (today's folder is partial). Times are "HHmm"
 * joined by commas ("0000,0010,0030"); "" is a day with no file at all. A layer that could not be listed
 * keeps its previous entry, so its newest day may be older than `generated`.
 */
export interface SlotsSnapshot {
  generated: string;
  days: number;
  layers: Record<string, { step: string; days: Record<IsoDate, string> }>;
}

/** One ERDDAP dataset's time coverage, as ERDDAP's `allDatasets` table gives it. */
export interface ErddapCoverage {
  /** Newest time on the axis, "YYYY-MM-DDTHH:MM:SSZ". */
  maxTime: string;
  /** Average step between times, in whole seconds; absent when ERDDAP gives none. */
  timeSpacing?: number;
}

/**
 * public/snapshots/erddap.json: the newest time of every ERDDAP dataset a layer links to (scripts/snapshot/sources/erddap.mjs).
 * NOAA's ERDDAP copy of a product can lag the files the map draws; a link for a later date is a 404.
 */
export interface ErddapSnapshot {
  generated: string;
  datasets: Record<string, ErddapCoverage>; // ERDDAP dataset id
}

/** public/snapshots/index.json: what the last run produced (file → generated time). */
export interface SnapshotIndex {
  generated: string;
  files: Record<string, { generated: string; ok: boolean; note?: string }>;
}

export type SnapshotFetcher = (url: string) => Promise<Response>;

/** `p`, or `fallback` once `ms` have passed first: a stalled snapshot request must not hold up the UI. */
export function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    void p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/** Loads snapshot files relative to the app base, caching each file for the session. */
export function createSnapshotClient(
  baseUrl: string,
  snapshotsPath: string,
  get: SnapshotFetcher = (u) => fetch(u),
) {
  const root = `${baseUrl.replace(/\/?$/, "/")}${snapshotsPath.replace(/^\//, "")}`;
  const cache = new Map<string, Promise<unknown>>();
  const json = <T>(file: string): Promise<T | null> => {
    if (!cache.has(file)) {
      cache.set(
        file,
        get(root + file)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      );
    }
    return cache.get(file) as Promise<T | null>;
  };
  return {
    /** Absolute URL of a snapshot file (for mirrored KML/CSV the map loads directly). */
    url: (file: string) => root + file,
    latest: () => json<LatestSnapshot>("latest.json"),
    slots: () => json<SlotsSnapshot>("slots.json"),
    sectors: (layerId: string) => json<SectorSnapshot>(`sectors/${layerId}.json`),
    index: () => json<SnapshotIndex>("index.json"),
    /** ERDDAP's newest times. Fetched on the first call (the point popup, the time-series tool), never at load. */
    erddap: () => json<ErddapSnapshot>("erddap.json"),
    json,
  };
}

export type SnapshotClient = ReturnType<typeof createSnapshotClient>;
