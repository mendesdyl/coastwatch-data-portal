// Info dialog content, derived only from a layer's config (and the latest-date snapshot).
// Pure: no DOM, so the field mapping is unit-testable.
import type { LayerConfig } from "../../core/types";

export interface InfoLink {
  label: string;
  url: string;
}

export interface InfoContent {
  title: string;
  description?: string;
  sampleImage?: string;
  /** Label/value rows (coverage, time step, units, ...). */
  facts: { label: string; value: string; kind?: "units" }[];
  links: InfoLink[];
  /** Why geographic/temporal coverage is not shown inline, when it is not. */
  coverageNote?: string;
}

const UNITS: Record<string, [string, string]> = {
  D: ["day", "days"],
  M: ["month", "months"],
  Y: ["year", "years"],
};

/** "P1D" → "Daily", "P8D" → "8-day", "PT10M" → "10-minute", "P1M" → "Monthly". */
export function describeStep(step: string | undefined): string | undefined {
  const m = /^P(?:(\d+)([YMD]))?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(step ?? "");
  if (!m) return undefined;
  const [, n, u, h, min] = m;
  if (n && u) {
    if (n === "1") return { D: "Daily", M: "Monthly", Y: "Yearly" }[u];
    return `${n}-${UNITS[u]?.[0] ?? u}`;
  }
  if (h) return h === "1" ? "Hourly" : `${h}-hour`;
  if (min) return `${min}-minute`;
  return undefined;
}

/** Normalise a DOI field ("doi.org/10...", "http://dx.doi.org/...", a publisher URL) to an https URL. */
export function doiUrl(doi: string): string {
  const d = doi.trim();
  if (/^https?:\/\//i.test(d)) return d.replace(/^http:\/\//i, "https://");
  if (/^(dx\.)?doi\.org\//i.test(d)) return `https://${d}`;
  if (/^10\.\d{4,}\//.test(d)) return `https://doi.org/${d}`;
  return d;
}

/** The ERDDAP dataset page, derived from the subset or time-series template (same host and path). */
export function erddapPage(cfg: LayerConfig): string | undefined {
  const t = cfg.data?.erddapSubset ?? cfg.data?.timeseries;
  const m = /^(https?:\/\/[^?]*?\/griddap\/[^/.?]+)\./.exec(t ?? "");
  return m ? `${m[1]}.html` : undefined;
}

export function infoContent(cfg: LayerConfig, latest?: string): InfoContent {
  const links: InfoLink[] = [];
  const add = (label: string, url: string | undefined) => {
    if (url && /^https?:\/\//i.test(url)) links.push({ label, url });
  };
  add("Product page", cfg.info?.url);
  if (cfg.info?.doi) add("DOI", doiUrl(cfg.info.doi));
  add("ERDDAP dataset", erddapPage(cfg));
  add("ISO metadata", cfg.info?.metadataUrl ?? cfg.data?.iso);
  add("Coverage (THREDDS WCS GetCapabilities)", cfg.info?.coverageUrl ?? cfg.data?.wcs);

  const facts: InfoContent["facts"] = [];
  const time = "time" in cfg.source ? cfg.source.time : undefined;
  const step = describeStep(time?.step);
  if (step) facts.push({ label: "Time step", value: step });
  if (latest) facts.push({ label: "Latest available", value: latest });
  if (cfg.style?.units) facts.push({ label: "Units", value: cfg.style.units, kind: "units" });
  if (cfg.status !== "active") facts.push({ label: "Status", value: cfg.statusNote ?? cfg.status });
  if (cfg.attribution) facts.push({ label: "Source", value: cfg.attribution });

  const hasCoverage = Boolean(cfg.info?.coverageUrl ?? cfg.data?.wcs);
  return {
    title: cfg.title,
    ...(cfg.description ? { description: cfg.description } : {}),
    ...(cfg.info?.sampleImage ? { sampleImage: cfg.info.sampleImage } : {}),
    facts,
    links,
    ...(hasCoverage
      ? {
          coverageNote:
            "Temporal and geographic coverage is published by the data server, which this page cannot read directly. Open the coverage document to see the extent.",
        }
      : {}),
  };
}
