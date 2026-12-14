// Loads and indexes the JSON config under public/config. Structural validation happens at build
// time (scripts/validate-config.mjs); here we only check what the code relies on at runtime.
import type { AppConfig, Config, LayerConfig, LayerTreeNode, PaletteConfig } from "./types";

export type Fetcher = (url: string) => Promise<unknown>;

export const fetchJson: Fetcher = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: HTTP ${res.status}`);
  return res.json();
};

interface LayerFile {
  layers: LayerConfig[];
}

/** baseUrl is where config/ lives, e.g. import.meta.env.BASE_URL. */
export async function loadConfig(baseUrl: string, get: Fetcher = fetchJson): Promise<Config> {
  const root = `${baseUrl.replace(/\/?$/, "/")}config/`;
  const [app, tree, palettes] = (await Promise.all([
    get(`${root}app.json`),
    get(`${root}layertree.json`),
    get(`${root}palettes.json`),
  ])) as [AppConfig, { groups: LayerTreeNode[] }, { palettes: PaletteConfig[] }];
  const files = (await Promise.all(app.layerFiles.map((f) => get(root + f)))) as LayerFile[];
  return buildConfig(
    app,
    files.flatMap((f) => f.layers),
    tree.groups,
    palettes.palettes,
  );
}

export function buildConfig(
  app: AppConfig,
  layerList: LayerConfig[],
  tree: LayerTreeNode[],
  palettes: PaletteConfig[],
): Config {
  const layers = new Map<string, LayerConfig>();
  for (const l of layerList) {
    if (layers.has(l.id)) throw new Error(`Duplicate layer id in config: ${l.id}`);
    layers.set(l.id, l);
  }
  return { app, layers, tree, palettes };
}

/** Index from legacy portal ids (dataset / radio ids) to layer ids, for old permalinks. */
export function legacyIndex(config: Config): Map<string, string> {
  const m = new Map<string, string>();
  for (const l of config.layers.values()) if (l.legacyId) m.set(l.legacyId, l.id);
  return m;
}

/** True when images from this URL's host may be requested with crossOrigin="anonymous". */
export function isCorsHost(app: AppConfig, url: string): boolean {
  try {
    return app.hosts[new URL(url).host]?.cors === true;
  } catch {
    return false;
  }
}

/** Every layer id referenced by the tree, depth-first, in display order. */
export function treeLayerIds(nodes: LayerTreeNode[]): string[] {
  return nodes.flatMap((n) => [...(n.layers ?? []), ...treeLayerIds(n.children ?? [])]);
}
