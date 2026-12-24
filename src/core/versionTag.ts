// The "v2.8 NRT" tag of a layer: text for the pill, label for its tooltip and screen readers. Pure.
import type { LayerConfig } from "./types";

const TYPES = { NRT: "near real-time", STD: "standard (science quality)" } as const;

export function versionTag(
  cfg: Pick<LayerConfig, "version" | "dataType">,
): { text: string; label: string } | null {
  const { version, dataType } = cfg;
  const text = [version && `v${version}`, dataType].filter(Boolean).join(" ");
  if (!text) return null;
  const type = dataType ? `${TYPES[dataType]} data` : "";
  const label = version
    ? [`Version ${version}`, type].filter(Boolean).join(", ")
    : type.charAt(0).toUpperCase() + type.slice(1);
  return { text, label };
}

export const dataTypeName = (t: keyof typeof TYPES): string =>
  TYPES[t].charAt(0).toUpperCase() + TYPES[t].slice(1);
